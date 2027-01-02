import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {createServer} from './server.mjs'
import {createOnlineStore} from './online-db.mjs'
import {requestTo} from './e2e/http.mjs'

const origin = 'https://example.org'
const b64 = (n,fill) => Buffer.alloc(n,fill).toString('base64')
const packet = (fill,n=40) => ({iv:b64(12,fill),ct:b64(n,fill)})
const vault = {v:1,id:b64(16,1),salt:b64(16,2),password:packet(3,48),recovery:packet(4,48)}
const annual = (revision,years={}) => ({vault,format:2,body:packet(revision),years})
const year = revision => ({revision,body:packet(revision)})
function fixture(t,guestOnly=false) {
  const db = new DatabaseSync(':memory:')
  db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('alice'),('bob')")
  const auth = !guestOnly && {api:{getSession: async ({headers}) => {
    const id = headers.get('test-owner')
    return id && {user:{id}}
  }}}
  const server = createServer({db,origin,auth})
  t.after(()=>{server.close();db.close()})
  const request = requestTo(server,'http://example.org')
  const tab = {'x-finora-guest':randomUUID()}
  const account = (id='alice')=>({'test-owner':id,'x-finora-user':id})
  const post = (path,body,headers={})=>request(path,{
    method:'POST',body:JSON.stringify(body),headers:{origin,'content-type':'application/json',...headers}
  })
  const get = (path,headers)=>request(path,{headers})
  return {db,tab,account,post,get}
}

test('guest without OAuth uses bounded opaque sessions and rejects stale and cross-origin writes',async t=>{
  const {db,tab,post,get} = fixture(t,true)
  const payload = {body:packet(1),expectedRevision:0}
  const submit = (p,h)=>post('/api/guest',p,{...tab,...h})
  assert.equal(await (await get('/api/guest',tab)).json(),null)
  assert.equal((await submit(payload,{origin:'https://bad.example'})).status,403)
  assert.equal((await submit({...payload,body:{value:123}})).status,400)
  assert.equal((await submit({...payload,body:packet(2,1100000)})).status,413)
  const created = await submit(payload)
  const cookieHeader = created.headers.get('set-cookie')
  assert.match(cookieHeader,/^__Host-.*HttpOnly.*SameSite=Lax.*Secure/)
  const cookie = cookieHeader.split(';')[0]
  const stored = db.prepare('SELECT * FROM finora_guest_sessions').get()
  assert.ok(!JSON.stringify(stored).includes(cookie.split('=')[1]))
  assert.equal(await (await get('/api/guest',{cookie})).json(),null)
  const headers = {cookie,...tab}
  assert.deepEqual(await (await get('/api/guest',headers)).json(),
    {revision:1,expiresAt:stored.expires_at,body:payload.body})
  assert.equal((await submit(payload,headers)).status,409)
  const edit = {expectedRevision:1,body:packet(2)}
  const updated = await submit(edit,headers)
  assert.deepEqual(await updated.json(),{revision:2,expiresAt:stored.expires_at})
  assert.equal((await submit(edit,headers)).status,409)
  db.exec('UPDATE finora_guest_sessions SET expires_at=1')
  assert.equal(await (await get('/api/guest',headers)).json(),null)
  assert.equal((await submit({...edit,expectedRevision:2},headers)).status,409)
  createOnlineStore(db,false).cleanup()
  assert.equal(db.prepare('SELECT count(*) AS n FROM finora_guest_sessions').get().n,0)
})

test('guest promotion commits atomically, survives request retry, binds the current generation',async t=>{
  const {db,tab,post,get,account} = fixture(t)
  const guest = await post('/api/guest',{body:packet(1),expectedRevision:0},tab)
  const cookie = guest.headers.get('set-cookie').split(';')[0]
  const headers = {...account(),...tab,cookie}
  const first = {data:annual(1,{2025:year(1),2026:year(1)}),expectedRevision:0,guestRevision:1,requestId:randomUUID()}
  const write = data => post('/api/profile',data,headers)
  assert.equal((await write({...first,guestRevision:2})).status,409)
  assert.equal((await write({...first,data:annual(1,{2025:year(2)})})).status,400)
  assert.ok(await (await get('/api/guest',headers)).json())
  assert.equal((await (await get('/api/profile',headers)).json()).revision,0)
  const saved = await write(first)
  assert.equal(saved.status,200)
  assert.match(saved.headers.get('set-cookie'),/Max-Age=0/)
  assert.equal(await (await get('/api/guest',headers)).json(),null)
  assert.deepEqual(await (await post('/api/profile',first,account())).json(),{revision:1})
  assert.equal((await write({...first,data:annual(1)})).status,409)
  const active = await get('/api/profile',headers)
  const expectedCommitId = active.headers.get('x-finora-commit')
  const payload = {expectedCommitId,expectedRevision:1,data:annual(2)}
  assert.equal((await write({...payload,expectedCommitId:'stale'})).status,409)
  const restored = createOnlineStore(db,true,randomUUID())
  assert.throws(()=>restored.save('alice',payload,''),{status:409})
  assert.equal((await write(payload)).status,200)
})

test('history reconstructs immutable years across sparse updates, deletions and re-adds',async t=>{
  const {db,get,post,account} = fixture(t)
  const headers = account()
  const changes = [{2024:year(1),2025:year(1)}, {2025:year(2)}, {2024:null}, {2024:year(4)}, {}]
  const snapshots = []
  for (const [i,years] of changes.entries()) {
    const previous = await get('/api/profile',headers)
    const result = await post('/api/profile',{expectedRevision:i,expectedCommitId:previous.headers.get('x-finora-commit'),
      data:annual(i+1,years)},headers)
    assert.equal(result.status,200)
    snapshots.push(await (await get('/api/profile',headers)).json())
  }
  assert.equal((await get('/api/history')).status,401)
  assert.equal((await get('/api/history/2',account('bob'))).status,404)
  const list = await (await get('/api/history',headers)).json()
  assert.deepEqual(list.map(row=>row.revision),[4,3,2,1])
  for (const {revision} of list)
    assert.deepEqual(await (await get('/api/history/'+revision,headers)).json(),snapshots[revision-1])
  assert.equal(db.prepare('SELECT count(*) AS n FROM finora_year_versions').get().n,2)
  createOnlineStore(db,true,'fixture').cleanup(Date.now()+31*86400000)
  assert.deepEqual(await (await get('/api/history',headers)).json(),[])
  assert.equal(db.prepare('SELECT count(*) AS n FROM finora_year_versions').get().n,0)
  assert.deepEqual(await (await get('/api/profile',headers)).json(),snapshots.at(-1))
})

test('migration keeps old sealed profile readable in history, never archives legacy plaintext',async t=>{
  const {db,get,post,account} = fixture(t)
  const encrypted = {vault,body:packet(2)}
  const plain = {version:1,demo:false,goals:{2025:1},snapshots:[]}
  for (const [id,original] of [['bob',encrypted],['alice',plain]]) {
    const headers = account(id)
    db.prepare('INSERT INTO finora_profiles VALUES(?,1,?)').run(id,JSON.stringify(original))
    const before = await get('/api/profile',headers)
    const response = await post('/api/profile',{expectedCommitId:before.headers.get('x-finora-commit'),
      expectedRevision:1,data:annual(2,{2025:year(2)})},headers)
    assert.equal(response.status,200)
  }
  assert.equal((await get('/api/history/1',account())).status,404)
  assert.deepEqual(await (await get('/api/history/1',account('bob'))).json(),{revision:1,data:encrypted})
})
