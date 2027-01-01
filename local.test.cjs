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
  const localStorage = {
    getItem: key => key === 'pfm.data.v1' ? raw : other.get(key) ?? null,
    setItem: (key, value) => { if(key==='pfm.data.v1') raw=value;else other.set(key,value) }
  }
  function tab() {
    const context = vm.createContext({ Date:{now:()=>Date.now()+days*86400000}, indexedDB, localStorage, location: { protocol } })
    for (const name of ['locale.js', 'holdings.js', 'storage.js', 'local.js']) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context)
    }
    return context.LocalPFM
  }
  return { tab, advance:n=>{days+=n}, original: () => raw }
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
