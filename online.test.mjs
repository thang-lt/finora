import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createOnlineStore} from './online-db.mjs'
import './storage.js'
import './argon2id.js'
import './vault.js'
import './cloud.js'
import './online.js'

const blank = {version:1,demo:false,goals:{},snapshots:[]}
const sample = {...blank,goals:{2024:1000},snapshots:[
  {month:'2025-01',items:[{id:'a',name:'Personal savings',category:'bank',value:987654}]}
]}

function fixture(t) {
  const memory = new Map()
  globalThis.sessionStorage = {
    getItem:key => memory.get(key) ?? null,
    setItem:(key,value) => memory.set(key,value),
    removeItem:key => memory.delete(key)
  }
  t.after(() => {
    LocalPFM.clear()
    VaultPFM.lock()
    delete globalThis.sessionStorage
  })
  const state = {memory,revision:0,history:new Map(),requests:[]}
  const reply = data => Response.json(data,{headers:{'X-Finora-Commit':'commit-'+state.revision}})
  t.mock.method(globalThis,'fetch',async (path,{headers,body}) => {
    if (state.offline) throw Error('no connection')
    const payload = body && JSON.parse(body)
    if (path === '/api/guest') {
      const id = headers['X-Finora-Guest']
      assert.ok(id)
      if (!payload) return state.guest ? reply(state.guest) : new Response(null,{status:204})
      assert.equal(payload.expectedRevision,state.guest?.revision || 0)
      state.guest = {body:payload.body,revision:payload.expectedRevision+1,expiresAt:Date.now()+86400000}
      state.guestId = id
      if (state.loseGuestAck) throw Error('response lost')
      return reply(state.guest)
    }
    assert.equal(headers['X-Finora-User'],'owner')
    if (path === '/api/history')
      return reply([...state.history.keys()].map(revision => ({revision,time:1000})))
    if (path.startsWith('/api/history/')) return reply(state.history.get(Number(path.split('/').at(-1))))
    assert.equal(path,'/api/profile')
    if (!payload) return reply({revision:state.revision,data:state.data})
    state.requests.push(payload)
    if (state.last === payload.requestId) {
      assert.deepEqual(payload,state.requests.at(-2))
      return reply({revision:state.revision})
    }
    if (state.conflict) return new Response(null,{status:409})
    assert.equal(payload.expectedRevision,state.revision)
    if (state.revision) {
      assert.equal(payload.expectedCommitId,'commit-'+state.revision)
      state.history.set(state.revision,{revision:state.revision,data:state.data})
    }
    if (payload.guestRevision) {
      assert.equal(headers['X-Finora-Guest'],state.guestId)
      assert.equal(payload.guestRevision,state.guest.revision)
      state.guest = null
    }
    const years = {...state.data?.years}
    for (const [year,packet] of Object.entries(payload.data.years)) {
      if (packet) years[year]=packet
      else delete years[year]
    }
    state.data = {...payload.data,years}
    state.revision++
    state.last = payload.requestId
    if (state.loseAck) throw Error('response lost')
    return reply({revision:state.revision})
  })
  return state
}

test('guest survives redirect with only session secret, rejects corruption and never stages offline saves',async t => {
  const state = fixture(t)
  await LocalPFM.open()
  state.loseGuestAck = true
  assert.equal(await LocalPFM.save(sample,0),1)
  assert.doesNotMatch(JSON.stringify([[...state.memory],state.guest]),/Personal savings|987654|snapshots/)
  const drafts = LocalPFM.drafts('guest')
  drafts.setItem('guest:one','sensitive')
  LocalPFM.clear()
  assert.equal(drafts.getItem('guest:one'),null)
  assert.deepEqual((await LocalPFM.open()).data,sample)
  state.offline = true
  await assert.rejects(LocalPFM.save(blank,1))
  assert.deepEqual(LocalPFM.read().data,sample)
  state.offline = false
  state.guest.revision++
  await assert.rejects(LocalPFM.open())
})

test('claim binds guest, reuses request ID on retry and restores history after password rotation',async t => {
  const state = fixture(t)
  await LocalPFM.open()
  await LocalPFM.save(sample,0)
  const {box} = await VaultPFM.create('owner','online test secret')
  VaultPFM.activate(box)
  await CloudPFM.forUser('owner').upload(blank,0,box)
  await LocalPFM.open('owner')
  const guest = await LocalPFM.guest()
  const claim = () => LocalPFM.moveGuest(guest.data,1,guest.revision)
  state.conflict = true
  await assert.rejects(claim(),{status:409})
  assert.deepEqual(LocalPFM.read().data,blank)
  assert.equal(state.memory.size,1)
  state.conflict = false
  state.loseAck = true
  await assert.rejects(claim())
  state.loseAck = false
  assert.equal(await claim(),2)
  assert.equal(state.memory.size,0)
  assert.deepEqual(Object.keys(state.data.years),['2024','2025'])
  assert.doesNotMatch(JSON.stringify(state.requests),/Personal savings|987654|snapshots/)
  const receipt = {}
  const edited = {...sample,goals:{2024:3000}}
  await LocalPFM.save(edited,2,'edit',receipt)
  assert.deepEqual(Object.keys(state.requests.at(-1).data.years),['2024'])
  assert.equal(receipt.id,'2')
  const rotated = await box.rewrap('new online test secret')
  const remote = CloudPFM.forUser('owner')
  await remote.read()
  await remote.upload(edited,3,rotated.box)
  VaultPFM.activate(rotated.box)
  await LocalPFM.open('owner')
  assert.equal((await LocalPFM.history()).length,3)
  assert.deepEqual(await LocalPFM.restore(receipt.id),sample)
  assert.deepEqual(LocalPFM.read().data,edited)
})

test('SQLite accepts annual guest migration, rejects same revision from a different generation',async t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  let store = createOnlineStore(db,true,'before')
  const memory = new Map(), cookies = new Map()
  globalThis.sessionStorage = {
    getItem:key => memory.get(key) ?? null,
    setItem:(key,value) => memory.set(key,value),
    removeItem:key => memory.delete(key)
  }
  t.after(() => {
    LocalPFM.clear()
    VaultPFM.lock()
    delete globalThis.sessionStorage
  })
  t.mock.method(globalThis,'fetch',async (path,{headers,body}) => {
    const id = headers['X-Finora-User']
    const tab = headers['X-Finora-Guest']
    const token = cookies.get(tab) || ''
    const reply = (value,commitId) => Response.json(value,{headers:{'X-Finora-Commit':commitId}})
    if (path === '/api/guest') {
      if (!body) return Response.json(store.guest(token))
      const {token:issued,...result} = store.saveGuest(token,JSON.parse(body))
      if (issued) cookies.set(tab,issued)
      return Response.json(result)
    }
    if (path.startsWith('/api/history/')) return Response.json(store.history(id,Number(path.split('/').at(-1))))
    assert.equal(path,'/api/profile')
    if (!body) {
      const {row,commitId} = store.read(id,Number(headers['X-Finora-Since']))
      return reply(row,commitId)
    }
    try {
      const {revision,commitId} = store.save(id,JSON.parse(body),token)
      return reply({revision},commitId)
    } catch (error) {
      if (error.status===409) return new Response(null,{status:409})
      throw error
    }
  })
  await LocalPFM.open()
  await LocalPFM.save(sample,0)
  const {box} = await VaultPFM.create('owner','online test secret')
  VaultPFM.activate(box)
  await CloudPFM.forUser('owner').upload(blank,0,box)
  await LocalPFM.open('owner')
  const guest = await LocalPFM.guest()
  await LocalPFM.moveGuest(guest.data,1,guest.revision)
  assert.equal(db.prepare('SELECT count(*) n FROM finora_guest_sessions').get().n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM finora_years').get().n,2)
  await LocalPFM.save({...sample,goals:{}},2)
  assert.deepEqual(await LocalPFM.restore('2'),sample)
  store = createOnlineStore(db,true,'after')
  await assert.rejects(LocalPFM.save(blank,3),{status:409})
  assert.equal(store.read('owner').row.revision,3)
})
