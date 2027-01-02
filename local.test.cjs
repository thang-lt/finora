const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
// Run with fake-indexeddb on NODE_PATH to exercise the IndexedDB transactions in Node.
let IDBFactory
try { ({ IDBFactory } = require('fake-indexeddb')) } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error
}
const idbTest = IDBFactory ? test : test.skip
const profile = amount => ({ version: 1, demo: false, snapshots: [], goals: { 2026: amount } })
function fixture(raw, protocol = 'https:') {
  const indexedDB = IDBFactory && new IDBFactory()
  let days = 0
  const other = new Map()
  const secret = crypto.subtle.generateKey({name:'AES-GCM', length:256}, false, ['encrypt','decrypt'])
  const VaultPFM = {box(userId) {
    const cipher = (iv, purpose) => ({name:'AES-GCM', iv, additionalData:Buffer.from(JSON.stringify([userId,purpose]))})
    return {
      userId, envelope:{id:userId},
      async seal(value, purpose) {
        const iv = crypto.getRandomValues(new Uint8Array(12))
        const data = await crypto.subtle.encrypt(cipher(iv, purpose), await secret, Buffer.from(JSON.stringify(value)))
        return {iv, data:Buffer.from(data).toString('base64')}
      },
      async open({iv, data}, purpose) {
        const value = await crypto.subtle.decrypt(cipher(Uint8Array.from(Object.values(iv)), purpose), await secret, Buffer.from(data,'base64'))
        return JSON.parse(Buffer.from(value).toString())
      }
    }
  }}
  const localStorage = {
    get length() {return other.size},
    key: i => Array.from(other.keys())[i],
    removeItem: key => { if(key==='pfm.data.v1') raw=null;else other.delete(key) },
    getItem: key => key === 'pfm.data.v1' ? raw : other.get(key) ?? null,
    setItem: (key, value) => { if(key==='pfm.data.v1') raw=value;else other.set(key,value) }
  }
  function tab(vault = VaultPFM) {
    const context = vm.createContext({ Date:{now:()=>Date.now()+days*86400000}, indexedDB, localStorage, VaultPFM:vault,
      structuredClone, crypto, TextEncoder, location: { protocol } })
    for (const name of ['locale.js', 'holdings.js', 'storage.js', 'local.js']) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context)
    }
    return context.LocalPFM
  }
  async function records(entries = {}) {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open('finora', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('profile')
      open.onsuccess = () => {
        const tx = open.result.transaction('profile','readwrite')
        const store = tx.objectStore('profile')
        for (const [key,value] of Object.entries(entries)) store.put(value,key)
        const keys = store.getAllKeys(), values = store.getAll()
        tx.oncomplete = () => resolve(Object.fromEntries(keys.result.map((k,i) => [k,values.result[i]])))
        tx.onabort = () => reject(tx.error)
      }
    })
  }
  return { tab, box:VaultPFM.box, advance:n=>{days+=n}, records, localStorage, original: () => raw }
}

test('opening the standalone file preserves legacy saves and rejects sync', async () => {
  const local = fixture(null, 'file:').tab()
  assert.equal(local.canSync, false)
  const { revision } = await local.open()
  const next = await local.save(profile(1), revision)
  await assert.rejects(local.commit(profile(2), next, {}), /đồng bộ/i)
  await assert.rejects(local.save(profile(3), revision), /tab khác/)
  assert.equal((await local.read()).data.goals[2026], 1)
})

idbTest('migrate only once and preserve the checkpoint through offline edits', async () => {
  const raw = JSON.stringify(profile(1))
  const db = fixture(raw)
  const local = db.tab()
  const { data, revision } = await local.open()
  assert.equal(data.goals[2026], 1)
  const next = await local.commit(profile(2), revision, { base: profile(2) })
  await local.save(profile(3), next)
  const reloaded = db.tab()
  assert.equal((await reloaded.open()).data.goals[2026], 3)
  assert.equal((await reloaded.meta()).base.goals[2026], 2)
  assert.equal(db.original(), raw)
})

idbTest('concurrent writes cannot overwrite one another or mix checkpoints', async () => {
  const db = fixture(null)
  const a = db.tab(), b = db.tab()
  const { revision, data } = await a.open()
  assert.equal(data, null)
  const attempts = await Promise.allSettled([a, b].map((tab, i) =>
    tab.commit(profile(i + 1), revision, { number: i + 1 })))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.match(attempts.find(result => result.status === 'rejected').reason.message, /tab khác/)
  assert.equal((await a.read()).data.goals[2026], (await b.meta()).number)
})

idbTest('invalid original remains downloadable until explicit recovery', async () => {
  const db = fixture('{')
  const local = db.tab()
  await assert.rejects(local.open(), /JSON/)
  assert.equal(await local.recover(), '{')
  await local.save(profile(5), null)
  await assert.rejects(local.save(profile(6), null), /tab khác/)
  assert.equal((await db.tab().open()).data.goals[2026], 5)
  assert.equal(db.original(), '{')
})

idbTest('linked profiles, checkpoints and recovery exports stay isolated across sign-outs', async () => {
  const db = fixture(JSON.stringify(profile(10)))
  const owner = db.tab()
  const {revision} = await owner.open('alice')
  const guest=await owner.guest()
  const transferred=await owner.moveGuest(guest.data,revision,guest.revision)
  await owner.commit(profile(20), transferred, {userId:'alice', base:profile(20)})
  for (const account of [null,'bob']) {
    const other = db.tab()
    assert.equal((await other.open(account)).data, null)
    assert.equal(await other.recover(), null)
    assert.equal((await other.meta()).base, undefined)
  }
  assert.equal((await db.tab().open('alice')).data.goals[2026], 20)
})

idbTest('signed in edits before sync stay private even after cancelling setup', async () => {
  const db = fixture(JSON.stringify(profile(5)))
  const tab = db.tab()
  const start = await tab.open('alice')
  assert.equal(start.data, null)
  await tab.save(profile(72), start.revision)
  assert.equal((await db.tab().open()).data.goals[2026], 5)
  assert.equal((await db.tab().open('bob')).data, null)
  assert.equal((await db.tab().open('alice')).data.goals[2026], 72)
})

idbTest('guest transfer checks both revisions and moves version history atomically', async () => {
  const db = fixture(JSON.stringify(profile(5)))
  const guest = db.tab(), owner = db.tab()
  const first = await guest.open()
  const account = await owner.open('alice')
  const second = await guest.save(profile(6),first.revision)
  await assert.rejects(owner.moveGuest(profile(5),account.revision,first.revision), /tab khác/)
  assert.equal((await owner.read()).data, null)
  assert.equal((await guest.read()).data.goals[2026], 6)
  const rev = await owner.save(profile(9),account.revision)
  await assert.rejects(owner.moveGuest(profile(6),account.revision,second), /tab khác/)
  await owner.moveGuest(profile(6),rev,second)
  const versions = await owner.history()
  assert.equal(versions.length,3)
  assert.equal((await owner.restore(versions[2].id)).goals[2026],5)
  assert.equal((await guest.history()).length,0)
  assert.equal((await guest.read()).data,null)
  await assert.rejects(guest.restore(versions[0].id))
  await assert.rejects(guest.save(profile(8),second), /tab khác/)
})

for (const protocol of ['https:', 'file:']) {
  const run = protocol === 'file:' ? test : idbTest
  run(protocol+' updates old sample stocks in each saved month', async () => {
    const snapshots = ['2026-04', '2026-05', '2026-06'].map((month, index) => ({month, items:[
      {id:'stocks', name:index === 0 ? 'Stock portfolio' : 'Danh mục cổ phiếu', category:'stock',
        value:250000000, pricing:{quantity:'5000', unit:'share', unitPrice:50000}},
      {id:'cash', name:'Cash', category:'cash', value:123}
    ]}))
    const sample = {...profile(30), demo:true, snapshots}
    const db = fixture(JSON.stringify(sample),protocol)
    const tab = db.tab()
    await tab.open()
    const upgraded = await tab.demo()
    for (const snapshot of upgraded.snapshots) {
      assert.deepEqual(Array.from(snapshot.items, item => item.name), ['HPG', 'VIC', 'Cash'])
      assert.equal(snapshot.items.reduce((sum, item) => sum + item.value, 0), 250000123)
    }
    assert.equal(upgraded.goals[2026], 30)
    assert.deepEqual(await tab.demo(), upgraded)
  })

  run(protocol+' legacy demo remains accessible and separate after personal imports', async () => {
    const sample = {...profile(30),demo:true}
    const db = fixture(JSON.stringify(sample),protocol)
    const tab = db.tab()
    const first = await tab.open()
    assert.equal(first.data?.goals[2026],undefined)
    assert.equal((await tab.demo()).goals[2026],30)
    const revision = await tab.save(profile(50),first.revision)
    await tab.demo({...sample,goals:{2026:40}})
    assert.equal((await tab.read()).data.goals[2026],50)
    await tab.save(profile(70),revision,'Import')
    const next = db.tab()
    await next.open()
    assert.equal((await next.demo()).goals[2026],40)
    assert.equal((await next.read()).data.goals[2026],70)
    const entry = (await next.history())[0]
    assert.equal(entry.label,'Import')
    assert.equal((await next.restore(entry.id)).goals[2026],50)
  })
}

idbTest('local snapshots expire after 30 days, never accessible to other users', async () => {
  const db = fixture(null)
  const tab = db.tab()
  await tab.open('alice')
  const rev = await tab.save(profile(10),0)
  await tab.save(profile(20),rev)
  const [entry] = await tab.history()
  const bob = db.tab()
  await bob.open('bob')
  await assert.rejects(bob.restore(entry.id))
  db.advance(31)
  assert.equal((await tab.history()).length,0)
  await assert.rejects(tab.restore(entry.id))
  assert.equal((await tab.read()).data.goals[2026],20)
})

idbTest('encrypted slots reject parallel edits, swapped rows, locked reads and corrupted writes', async () => {
  const db = fixture(null)
  const alice = db.tab(), other = db.tab()
  await alice.open('alice')
  await other.open('alice')
  assert.equal(await alice.hasVault('alice'), true)
  const attempts = await Promise.allSettled([alice,other].map((tab,i) =>
    tab.commit(profile(41+i),0,{userId:'alice',base:profile(41+i)})))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length,1)
  assert.equal((await alice.read()).data.goals[2026],(await other.meta()).base.goals[2026])
  await assert.rejects(db.tab({box(){ throw new Error('locked') }}).open('alice'),/locked/)
  const row = (await db.records())['account:alice']
  await db.records({'account:bob':row})
  await assert.rejects(db.tab().open('bob'))
  row.sealed.data = 'broken'
  await db.records({'account:alice':row})
  await assert.rejects(alice.save(profile(88),null))
  await assert.rejects(alice.save(profile(88),1))
  assert.deepEqual((await db.records())['account:alice'],row)
})

idbTest('credential verification reads only the candidate checkpoint and never activates or migrates', async () => {
  const db = fixture(null)
  const owner = db.tab(), guest = db.tab({box(){throw new Error('locked')}})
  await guest.open()
  await owner.open('alice')
  await owner.commit(profile(9),0,{userId:'alice',cloudRevision:23})
  const before = await db.records({'account:legacy':{raw:JSON.stringify(profile(10)),revision:1}})
  assert.equal(await guest.verifyBox(db.box('alice')),23)
  assert.equal(await guest.verifyBox(db.box('bob')),0)
  assert.equal(await guest.verifyBox(db.box('legacy')),0)
  await assert.rejects(guest.verifyBox(fixture(null).box('alice')))
  assert.equal((await guest.read()).data,null)
  assert.deepEqual(await db.records(),before)
})

idbTest('migrates legacy linked user, history, checkpoints, demo and drafts without exposing data', async () => {
  const raw = JSON.stringify(profile(1357913579))
  const db = fixture(raw)
  const slot = 'account:alice', id = 'version:current:1:0:0'
  const draft = 'finora.draft.v1:account%3Aalice:personal:2026-01'
  db.localStorage.setItem(draft,raw)
  await db.records({
    current:{raw,revision:2,history:[{time:Date.now(),id,label:'Personal'}],
      meta:{userId:'alice',base:profile(1357913579),backup:{local:profile(1357913579)}},
      demoRaw:JSON.stringify({...profile(1357913579),demo:true})},
    [id]:raw
  })
  const alice = db.tab()
  assert.equal((await alice.open('alice')).data.goals[2026],1357913579)
  assert.equal((await alice.restore(id)).goals[2026],1357913579)
  assert.equal((await alice.meta()).backup.local.goals[2026],1357913579)
  assert.equal((await alice.demo()).goals[2026],1357913579)
  assert.equal((await db.tab().open()).data,null)
  assert.equal(db.original(),null)
  assert.doesNotMatch(JSON.stringify(await db.records()), /1357913579|Personal|goals|demoRaw/)
  const sealed = db.localStorage.getItem(draft)
  assert.doesNotMatch(sealed, /1357913579|goals/)
  assert.equal(await alice.drafts(slot).decode(draft,sealed),raw)
  await assert.rejects(alice.drafts(slot).decode(draft+'a',sealed))
  await assert.rejects(alice.drafts(slot).decode(draft,raw))
  assert.throws(() => alice.drafts('guest'))
  assert.throws(() => alice.drafts('account:bob'))
})

idbTest('aborted history migration preserves originals for a later retry', async () => {
  const db = fixture(null)
  const id = 'version:account:alice:0:0:0'
  const slot = {raw:JSON.stringify(profile(8)),revision:2,history:[{id,time:Date.now()}],meta:{}}
  await db.records({'account:alice':slot})
  await assert.rejects(db.tab().open('alice'))
  assert.deepEqual((await db.records())['account:alice'],slot)
  await db.records({[id]:JSON.stringify(profile(6))})
  const tab = db.tab()
  assert.equal((await tab.open('alice')).data.goals[2026],8)
  assert.equal((await tab.restore(id)).goals[2026],6)
})

idbTest('local-only setup checks the header, moves guest drafts and removes a matching legacy copy', async () => {
  const db = fixture(JSON.stringify(profile(10)))
  const tab = db.tab(), id = tab.deviceId
  const header = {id:'first'}
  assert.equal(await tab.localHeader(),null)
  await tab.saveHeader(header)
  await assert.rejects(db.tab().saveHeader({id:'second'}))
  await tab.saveHeader({id:'rotated'},header)
  await assert.rejects(db.tab().saveHeader({id:'old'},header))
  assert.equal((await tab.localHeader()).id,'rotated')
  const guestKey = 'finora.draft.v1:guest:personal:2026-01'
  db.localStorage.setItem(guestKey,'draft')
  await tab.open(id)
  const guest = await tab.guest()
  await assert.rejects(tab.moveGuest(guest.data,1,guest.revision))
  assert.equal(db.localStorage.getItem(guestKey),'draft')
  assert.ok(db.original())
  await tab.moveGuest(guest.data,0,guest.revision)
  assert.equal(db.localStorage.getItem(guestKey),null)
  assert.equal(db.original(),null)
  assert.equal(await tab.guest(),null)
  const secure = tab.drafts('account:'+id)
  const dest = secure.prefix+'personal:2026-01'
  assert.equal(await secure.decode(dest,db.localStorage.getItem(dest)),'draft')
  assert.equal((await db.tab().open(id)).data.goals[2026],10)
  assert.doesNotMatch(JSON.stringify(await db.records()), /goals|snapshots/)
})

idbTest('guest with draft only can be protected without any saved profile', async () => {
  const db = fixture(null)
  const tab = db.tab()
  const key = 'finora.draft.v1:demo%3Aguest:demo:2026-03'
  db.localStorage.setItem(key,'sample draft')
  await tab.open(tab.deviceId)
  const guest = await tab.guest()
  await tab.moveGuest(guest.data,0,guest.revision)
  assert.equal(db.localStorage.getItem(key),null)
  const target = tab.drafts('demo:account:'+tab.deviceId)
  const dest = target.prefix + 'demo:2026-03'
  assert.equal(await target.decode(dest,db.localStorage.getItem(dest)),'sample draft')
})

idbTest('local protection blocks stale guest tabs and cloud claims while migration is pending', async () => {
  const db = fixture(JSON.stringify(profile(10)))
  const guest = db.tab(), cloud = db.tab(), device = db.tab()
  const {revision} = await guest.open()
  const next = await guest.save(profile(15),revision)
  const drafts = guest.drafts('guest')
  await cloud.open('alice')
  await device.saveHeader({id:'vault'})
  assert.equal(await cloud.guest(),null)
  await assert.rejects(cloud.moveGuest(profile(15),0,next))
  await assert.rejects(guest.save(profile(20),next))
  await assert.rejects(drafts.encode(drafts.prefix+'personal:2026-01','private'))
  await assert.rejects(db.tab().open())
  await device.open(device.deviceId)
  const source = await device.guest()
  await device.moveGuest(source.data,0,source.revision)
  assert.equal(db.original(),null)
  assert.equal((await device.restore((await device.history())[1].id)).goals[2026],10)
  assert.doesNotMatch(JSON.stringify(await db.records()),/goals|snapshots/)
})

idbTest('legacy demo-only device activation never promotes the sample to personal data', async () => {
  const db = fixture(JSON.stringify({...profile(80),demo:true}))
  const tab = db.tab()
  await tab.open(tab.deviceId)
  const source = await tab.guest()
  await tab.moveGuest(source.data,0,source.revision)
  assert.equal((await tab.read()).data.goals[2026],undefined)
  assert.equal((await tab.demo()).goals[2026],80)
  assert.equal(db.original(),null)
})

idbTest('reopening retries interrupted cleanup without deleting a newer guest value', async () => {
  const db = fixture(JSON.stringify(profile(77)))
  const tab = db.tab(), name = 'finora.draft.v1:guest:personal:2026-01'
  db.localStorage.setItem(name,'private draft')
  await tab.open(tab.deviceId)
  const guest = await tab.guest()
  const remove = db.localStorage.removeItem
  db.localStorage.removeItem = () => {throw new Error('interrupted')}
  await assert.rejects(tab.moveGuest(guest.data,0,guest.revision), /interrupted/)
  assert.ok((await db.records())['cleanup:account:'+tab.deviceId])
  assert.doesNotMatch(JSON.stringify(await db.records()),/private draft|goals/)
  db.localStorage.removeItem = remove
  db.localStorage.setItem(name,'newer value')
  assert.equal((await db.tab().open(tab.deviceId)).data.goals[2026],77)
  assert.equal(db.original(),null)
  assert.equal(db.localStorage.getItem(name),'newer value')
  assert.equal((await db.records())['cleanup:account:'+tab.deviceId],undefined)
})

idbTest('initial encryption refuses a missing or rolled-back cloud for linked legacy profiles',async()=>{
  for(const key of ['current','account:A']){
    const f=fixture(null)
    const tab=f.tab()
    const data=profile(500)
    await f.records({[key]:{revision:1,raw:JSON.stringify(data),meta:{userId:'A',cloudRevision:5,base:data}}})
    await assert.rejects(tab.checkEnrollment('A',0))
    await assert.rejects(tab.checkEnrollment('A',4))
    await tab.checkEnrollment('A',5)
    await tab.checkEnrollment('B',0)
    assert.equal((await f.records())[key].raw,JSON.stringify(data))
  }
})

idbTest('legacy draft migration resumes after quota exhaustion even if storage order changes', async () => {
  const db = fixture(null), storage = db.localStorage
  const names = ['personal:2026-01','personal:2026-02','personal:2026-03'].map(s =>
    'finora.draft.v1:account%3Aalice:'+s)
  const put = storage.setItem
  names.forEach((name,i) => put(name,'secret '+i))
  storage.setItem = (name,value) => {
    if (name === names[1]) throw new DOMException('Out of space','QuotaExceededError')
    put(name,value)
  }
  await assert.rejects(db.tab().open('alice'),{name:'QuotaExceededError'})
  const first = storage.getItem(names[0])
  assert.doesNotMatch(first,/secret/)
  assert.equal(storage.getItem(names[1]),'secret 1')
  assert.equal(storage.getItem(names[2]),'secret 2')
  storage.setItem = (name,value) => {
    storage.removeItem(name)
    put(name,value)
  }
  const reopened = db.tab()
  await reopened.open('alice')
  assert.equal(storage.getItem(names[0]),first)
  const drafts = reopened.drafts('account:alice')
  for (const [index,name] of names.entries()) {
    const encrypted = storage.getItem(name)
    assert.doesNotMatch(encrypted,/secret/)
    assert.equal(await drafts.decode(name,encrypted),'secret '+index)
  }
})

idbTest('device transfer retries a partially encrypted batch without deleting original drafts early', async () => {
  const db = fixture(JSON.stringify(profile(85))), storage = db.localStorage
  const names = ['2026-01','2026-02','2026-03'].map(month => 'finora.draft.v1:guest:personal:'+month)
  const put = storage.setItem
  names.forEach((name,i) => put(name,'secret '+i))
  const tab = db.tab()
  await tab.saveHeader({id:'device'})
  await tab.open(tab.deviceId)
  const guest = await tab.guest()
  const before = await db.records()
  storage.setItem = (name,value) => {
    if (name.endsWith('2026-02')) throw new DOMException('Out of space','QuotaExceededError')
    put(name,value)
  }
  await assert.rejects(tab.moveGuest(guest.data,0,guest.revision),{name:'QuotaExceededError'})
  assert.deepEqual(await db.records(),before)
  names.forEach((name,i) => assert.equal(storage.getItem(name),'secret '+i))
  const target = tab.drafts('account:'+tab.deviceId)
  const first = storage.getItem(target.prefix+'personal:2026-01')
  assert.ok(first && !first.includes('secret'))
  storage.setItem = put
  const next = db.tab()
  await next.open(next.deviceId)
  await next.moveGuest(guest.data,0,guest.revision)
  assert.equal(storage.getItem(target.prefix+'personal:2026-01'),first)
  assert.equal((await next.read()).data.goals[2026],85)
  for (const [index,name] of names.entries()) {
    assert.equal(storage.getItem(name),null)
    const key = target.prefix + name.split(':').slice(2).join(':')
    assert.equal(await target.decode(key,storage.getItem(key)),'secret '+index)
  }
})

idbTest('quota failure while appending encrypted history rolls back profile, checkpoint and archive', async t => {
  const tabDb = fixture(null), tab = tabDb.tab()
  await tab.open('alice')
  const revision = await tab.commit(profile(30),0,{userId:'alice',cloudRevision:7,base:profile(30)})
  const before = await tabDb.records()
  const {IDBObjectStore} = require('fake-indexeddb')
  const append = t.mock.method(IDBObjectStore.prototype,'add',() => {
    throw new DOMException('Out of space','QuotaExceededError')
  })
  const save = () => tab.commit(profile(31),revision,{userId:'alice',cloudRevision:8,base:profile(31)})
  await assert.rejects(save(),{name:'QuotaExceededError'})
  append.mock.restore()
  assert.deepEqual(await tabDb.records(),before)
  assert.equal((await tab.read()).data.goals[2026],30)
  assert.equal((await tab.meta()).cloudRevision,7)
  assert.equal((await tab.history()).length,0)
  assert.equal(await save(),revision+1)
  assert.equal((await tab.meta()).cloudRevision,8)
  assert.equal((await tab.history()).length,1)
})

idbTest('quota failure mid-migration preserves both legacy history rows and retries atomically', async t => {
  const db = fixture(null)
  const ids = ['version:account:alice:1:1:0','version:account:alice:0:1:0']
  const raw = JSON.stringify(profile(60))
  const original = await db.records({
    'account:alice':{revision:2,raw,history:ids.map(id => ({id,time:Date.now()})),meta:{userId:'alice'}},
    [ids[0]]:JSON.stringify(profile(50)),
    [ids[1]]:JSON.stringify(profile(40))
  })
  const {IDBObjectStore} = require('fake-indexeddb')
  const put = IDBObjectStore.prototype.put
  const fault = t.mock.method(IDBObjectStore.prototype,'put',function(value,key) {
    if (key === ids[1]) throw new DOMException('Out of space','QuotaExceededError')
    return put.call(this,value,key)
  })
  await assert.rejects(db.tab().open('alice'),{name:'QuotaExceededError'})
  fault.mock.restore()
  assert.deepEqual(await db.records(),original)
  const tab = db.tab()
  assert.equal((await tab.open('alice')).data.goals[2026],60)
  assert.equal((await tab.restore(ids[0])).goals[2026],50)
  assert.equal((await tab.restore(ids[1])).goals[2026],40)
  assert.doesNotMatch(JSON.stringify(await db.records()),/snapshots|goals/)
})

idbTest('encrypted v1 migrates and history shares unchanged annual packets until expiry', async () => {
  const db = fixture(null)
  const slot = 'account:alice'
  const data = {...profile(15),goals:{2024:10,2026:15}}
  const old = {raw:JSON.stringify(data),revision:1,history:[],meta:{}}
  await db.records({[slot]:{sealed:await db.box('alice').seal(old,slot)}})
  const tab = db.tab()
  assert.equal((await tab.open('alice')).data.goals[2024],10)
  const packets = async () => Object.keys(await db.records()).filter(key => key.startsWith('year:'))
  const before = await packets()
  assert.equal(before.length,2)
  await tab.save({...data,goals:{2024:10,2026:16}},1)
  assert.equal((await packets()).length,3)
  const [entry] = await tab.history()
  assert.equal((await tab.restore(entry.id)).goals[2026],15)
  db.advance(31)
  assert.equal((await tab.read()).data.goals[2026],16)
  const after = await packets()
  assert.equal(after.length,2)
  assert.ok(after.includes(before.find(key => key.includes(':2024:'))))
})
