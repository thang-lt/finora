import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync, backup} from 'node:sqlite'
import {IDBFactory} from 'fake-indexeddb'
import {createProfiles} from './profiles.mjs'
import './argon2id.js'
import './vault.js'
import './cloud.js'
import './local.js'
import './sync.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'finora-recovery-'))
  const path = join(dir, 'source.sqlite')
  const copy = join(dir, 'restore.sqlite')
  const previous = join(dir, 'previous.sqlite')
  let db
  t.after(() => {
    if (db?.isOpen) db.close()
    rmSync(dir, {recursive:true, force:true})
  })
  function open(file = path) {
    const initial = !db
    if (db?.isOpen) db.close()
    db = new DatabaseSync(file)
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL')
    if (initial) db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('alice'),('bob')")
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    return createProfiles(db)
  }
  const profiles = open()
  return {get db() { return db }, path, copy, previous, open, profiles}
}

const profile = name => ({version:1, demo:false, goals:{}, snapshots:[
  {month:'2026-01', items:[{id:'bank', name, category:'bank', value:123456}]}
]})

test('two legacy accounts migrate separately, offline edits merge, restored backups preserve account isolation', async t => {
  const f = fixture(t)
  const insert = f.db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)')
  const alice = profile('Synthetic Alice deposit')
  const bob = profile('Synthetic Bob deposit')
  insert.run('alice', 3, JSON.stringify(alice))
  insert.run('bob', 6, JSON.stringify(bob))
  let server = f.profiles
  let online = true
  // Only the transport is substituted. Exercise the real browser crypto,
  // sync, local transaction code and SQLite repository without OAuth or TCP.
  t.mock.method(globalThis, 'fetch', async (path, {headers,body}) => {
    assert.equal(path, '/api/profile')
    if (!online) throw Error('offline')
    const id = headers['X-Finora-User']
    if (!body) return Response.json(server.read(id))
    const {data,expectedRevision} = JSON.parse(body)
    return Response.json({revision:server.write(id, data, expectedRevision)})
  })
  for (const [name,value] of [
    ['indexedDB',new IDBFactory()],
    ['localStorage',{length:0, getItem:() => null}]
  ]) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, {configurable:true, value})
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old)
      else delete globalThis[name]
    })
  }
  t.after(() => VaultPFM.lock())
  const remote = CloudPFM.forUser('alice')
  const other = CloudPFM.forUser('bob')
  const sync = () => SyncPFM.run({userId:'alice', remote})
  const first = await VaultPFM.create('alice', 'alice migration fixture')
  const second = await VaultPFM.create('bob', 'bob migration fixture')
  assert.equal(await remote.upload((await remote.inspect()).data, 3, first.box), 4)
  assert.deepEqual(await other.inspect(), {data:bob,revision:6})
  assert.equal(await other.upload((await other.inspect()).data, 6, second.box), 7)
  VaultPFM.activate(first.box)
  await LocalPFM.open('alice')
  const local = await sync()
  assert.deepEqual(local.data, alice)
  await backup(f.db, f.previous)
  online = false
  const edited = {...alice, goals:{2027:1000}}
  await LocalPFM.save(edited, local.revision)
  await assert.rejects(sync())
  assert.deepEqual((await LocalPFM.read()).data, edited)
  assert.equal(server.read('alice').revision, 4)
  online = true
  // A second client added a different month while the first was offline.
  const added = [...alice.snapshots, {month:'2026-02',items:[]}]
  assert.equal(await remote.write({...alice, snapshots:added}, 4), 5)
  const expected = {...edited, snapshots:added}
  assert.deepEqual((await sync()).data, expected)
  assert.equal(server.read('alice').revision, 6)
  await backup(f.db, f.copy)
  VaultPFM.lock()
  server = f.open(f.copy)
  for (const name of ['Synthetic Alice deposit','Synthetic Bob deposit'])
    assert.equal(readFileSync(f.copy).includes(name), false)
  const restored = await remote.inspect()
  const restoredBob = await other.inspect()
  assert.equal(restoredBob.revision, 7)
  await assert.rejects(VaultPFM.unlock('bob', restored.data.vault, first.recovery, true))
  await assert.rejects(VaultPFM.unlock('alice', restored.data.vault, second.recovery, true))
  const a = await VaultPFM.unlock('alice', restored.data.vault, first.recovery, true)
  const b = await VaultPFM.unlock('bob', restoredBob.data.vault, second.recovery, true)
  assert.deepEqual(await other.decrypt(restoredBob, b), bob)
  await assert.rejects(remote.decrypt(restoredBob, a))
  VaultPFM.activate(a)
  assert.deepEqual(await remote.read(), {data:expected,revision:6})
  await LocalPFM.open('alice')
  const before = await LocalPFM.read()
  server = f.open(f.previous)
  await assert.rejects(sync(), /cũ hơn/)
  assert.deepEqual(await LocalPFM.read(), before)
  assert.equal(server.read('alice').revision, 4)
  server = f.open(f.copy)
  assert.deepEqual(await sync(), before)
})

// Storage fault tests only require valid wire shapes. The test above checks
// the actual keys and ciphertext. Large packets force dirty pages out to WAL.
const b64 = bytes => Buffer.alloc(bytes, 3).toString('base64')
const packet = bytes => ({iv:b64(12),ct:b64(bytes)})
const wire = bytes => ({
  vault:{v:1,id:b64(16),salt:b64(16),password:packet(48),recovery:packet(48)},
  body:packet(bytes)
})

test('process exit before commit discards spilled WAL pages, exit after commit preserves the write', t => {
  const f = fixture(t)
  const original = profile('Synthetic interrupted migration')
  const changed = wire(256 * 1024)
  f.db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)').run('alice', 1, JSON.stringify(original))
  const child = `
    import {DatabaseSync} from 'node:sqlite'
    import {readFileSync,statSync} from 'node:fs'
    import {createProfiles} from './profiles.mjs'
    const db = new DatabaseSync(process.argv[1])
    const profiles = createProfiles(db)
    db.exec('PRAGMA synchronous=FULL; PRAGMA cache_size=3; PRAGMA cache_spill=ON; BEGIN IMMEDIATE')
    const next = JSON.parse(readFileSync(0, 'utf8'))
    if (profiles.write('alice', next, 1) !== 2 || !db.isTransaction) throw Error('not staged')
    if (statSync(process.argv[1] + '-wal').size < 65536) throw Error('no WAL spill')
    if (process.argv[2] === 'commit') db.exec('COMMIT')
    process.exit(73) // No explicit close, rollback or acknowledgement.
  `
  for (const phase of ['staged','commit']) {
    f.db.close()
    const result = spawnSync(process.execPath, ['--input-type=module','-e',child,f.path,phase], {
      cwd:import.meta.dirname, windowsHide:true, timeout:10000, input:JSON.stringify(changed), encoding:'utf8'
    })
    assert.ifError(result.error)
    assert.equal(result.status, 73, result.stderr)
    const reopened = f.open()
    const committed = phase === 'commit'
    assert.deepEqual(reopened.read('alice'), committed ? {data:changed,revision:2} : {data:original,revision:1})
    if (committed) assert.throws(() => reopened.write('alice', changed, 1), {status:409})
  }
})

test('SQLite page limit during migration or subsequent writes preserves the last committed revision', t => {
  const f = fixture(t)
  const plain = profile('Synthetic pending migration')
  f.db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)').run('alice', 2, JSON.stringify(plain))
  const small = wire(100)
  f.profiles.write('bob', small, 0)
  const large = wire(128 * 1024)
  const pages = f.db.prepare('PRAGMA page_count').get().page_count
  f.db.exec('PRAGMA max_page_count=' + pages)
  for (const [id,revision] of [['alice',2],['bob',1]])
    assert.throws(() => f.profiles.write(id, large, revision), {errcode:13}) // SQLITE_FULL
  const reopened = f.open()
  assert.deepEqual(reopened.read('alice'), {data:plain,revision:2})
  assert.deepEqual(reopened.read('bob'), {data:small,revision:1})
  assert.equal(reopened.write('alice', large, 2), 3)
  assert.equal(reopened.write('bob', large, 1), 2)
  const retried = f.open()
  assert.deepEqual(retried.read('alice'), {data:large,revision:3})
  assert.deepEqual(retried.read('bob'), {data:large,revision:2})
})

test('annual migration, incremental sync, authenticated index and multi-year exports', async t => {
  const {profiles,db} = fixture(t)
  const {box} = await VaultPFM.create('alice','annual migration fixture')
  t.after(() => VaultPFM.lock())
  VaultPFM.activate(box)
  const vault = box.envelope
  const data = profile('Yearly savings')
  data.goals = {2024:1000,2026:2000}
  data.snapshots.unshift({month:'2025-12',items:[]})
  const body = await box.seal(data,'profile:1:'+JSON.stringify(VaultPFM.validate(vault)))
  profiles.write('alice',{vault,body},0)
  const writes = [], reads = []
  t.mock.method(globalThis,'fetch',async (path,{headers,body}) => {
    if (!body) {
      const row = profiles.read('alice',Number(headers['X-Finora-Since']))
      reads.push(row)
      return Response.json(row)
    }
    const request = JSON.parse(body)
    writes.push(request.data.years)
    return Response.json({revision:profiles.write('alice',request.data,request.expectedRevision)})
  })
  const remote = CloudPFM.forUser('alice')
  assert.deepEqual(await remote.read(),{revision:1,data,legacy:true})
  await remote.write(data,1)
  const initial = profiles.read('alice')
  assert.deepEqual(Object.keys(initial.data.years),['2024','2025','2026'])
  assert.deepEqual((await remote.read()).data,data)
  assert.deepEqual(reads.at(-1).data.years[2025],{revision:2})
  const edited = structuredClone(data)
  edited.snapshots[1].items[0].value++
  await remote.write(edited,2)
  assert.deepEqual(Object.keys(writes.at(-1)),['2026'])
  const saved = profiles.read('alice')
  assert.deepEqual(saved.data.years[2025],initial.data.years[2025])
  assert.equal(saved.data.years[2026].revision,3)
  assert.throws(() => profiles.write('alice',{vault,body},3),{status:409})
  const restored = await remote.decrypt(saved,box)
  assert.deepEqual(StoragePFM.fromJSON(StoragePFM.toJSON(restored)),edited)
  assert.deepEqual(StoragePFM.fromCSV(StoragePFM.toCSV(restored)),edited)
  for (const mutate of [
    years => delete years[2025],
    years => years[2026] = initial.data.years[2026],
    years => years[2025] = years[2024]
  ]) {
    const bad = structuredClone(saved)
    mutate(bad.data.years)
    await assert.rejects(remote.decrypt(bad,box))
  }
  // Fail after deleting a year. The old index and every packet must survive.
  db.exec("CREATE TRIGGER fail BEFORE UPDATE ON finora_years BEGIN SELECT RAISE(ABORT,'abort'); END")
  const replacement = profile('Replacement')
  await assert.rejects(remote.write(replacement,3))
  assert.deepEqual(profiles.read('alice'),saved)
  db.exec('DROP TRIGGER fail')
  await remote.write(replacement,3)
  assert.equal(writes.at(-1)[2024],null)
  assert.deepEqual(Object.keys(profiles.read('alice').data.years),['2026'])
  assert.deepEqual((await remote.read()).data,replacement)
  await remote.write({...replacement,snapshots:[]},4)
  assert.deepEqual(profiles.read('alice').data.years,{})
})
