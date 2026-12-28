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
  const localStorage = {
    getItem: key => key === 'pfm.data.v1' ? raw : null,
    setItem: (key, value) => { raw = value }
  }
  function tab() {
    const context = vm.createContext({ indexedDB, localStorage, location: { protocol } })
    for (const name of ['holdings.js', 'storage.js', 'local.js']) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context)
    }
    return context.LocalPFM
  }
  return { tab, original: () => raw }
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
  await owner.commit(profile(20), revision, {userId:'alice', base:profile(20)})
  for (const account of [null,'bob']) {
    const other = db.tab()
    assert.equal((await other.open(account)).data, null)
    assert.equal(await other.recover(), null)
    assert.equal((await other.meta()).base, undefined)
  }
  assert.equal((await db.tab().open('alice')).data.goals[2026], 20)
})
