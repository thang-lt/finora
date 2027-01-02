import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProfiles } from './profiles.mjs'

const base64 = (size, fill) => Buffer.alloc(size, fill).toString('base64')
const sealed = (size, fill) => ({iv:base64(12, fill), ct:base64(size, fill)})
const vault = {v:1, id:base64(16, 5), salt:base64(16, 1), password:sealed(48, 2), recovery:sealed(48, 3)}
const data = {vault, body:sealed(90, 4)}
const legacy = {version:1, demo:false, goals:{2026:500}, snapshots:[
  {month:'2026-01', items:[{id:'bank1', name:'Tiết kiệm', category:'bank', value:321}]}
]}

function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  return {db, profiles:createProfiles(db)}
}

test('SQLite retains the vault after reopening and rejects stale clients and replacement ids', t => {
  const dir = mkdtempSync(join(tmpdir(), 'finora-profile-'))
  const path = join(dir, 'test.sqlite')
  let db = new DatabaseSync(path)
  t.after(() => {
    if (db.isOpen) db.close()
    rmSync(dir, {recursive:true, force:true})
  })
  db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  const first = createProfiles(db)
  assert.equal(first.write('owner', data, 0), 1)
  db.close()
  db = new DatabaseSync(path)
  const next = createProfiles(db)
  assert.deepEqual(next.read('owner'), {data,revision:1})
  assert.throws(() => next.write('owner', {...data, goals:{2026:0}}, 1), {status:400})
  assert.throws(() => next.write('owner', {...data, vault:{...vault, id:base64(16, 9)}}, 1), {status:409})
  const rewrapped = {...data, vault:{...vault, salt:base64(16, 6), password:sealed(48, 7), recovery:sealed(48, 8)}}
  assert.equal(next.write('owner', rewrapped, 1), 2)
  assert.throws(() => next.write('owner', data, 1), {status:409})
  assert.deepEqual(next.read('owner'), {data:rewrapped, revision:2})
  db.exec("DELETE FROM user WHERE id='owner'")
  assert.equal(next.read('owner').data, null)
})

test('a legacy profile can be read and atomically migrated once, but never uploaded again', t => {
  const {db,profiles} = setup(t)
  db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)').run('owner', 7, JSON.stringify(legacy))
  assert.deepEqual(profiles.read('owner'), {data:legacy, revision:7})
  assert.throws(() => profiles.write('owner', legacy, 7), {status:400})
  assert.throws(() => profiles.write('owner', data, 0), {status:409})
  assert.deepEqual(profiles.read('owner'), {data:legacy, revision:7})
  assert.equal(profiles.write('owner', data, 7), 8)
  assert.throws(() => profiles.write('owner', data, 7), {status:409})
  assert.throws(() => profiles.write('owner', legacy, 8), {status:400})
  assert.equal(db.prepare('SELECT data FROM finora_profiles').get().data, JSON.stringify(data))
  assert.deepEqual(profiles.read('owner'), {data, revision:8})
})

test('migration checkpoints old plaintext WAL frames when no reader pins them', t => {
  const dir = mkdtempSync(join(tmpdir(), 'finora-wal-'))
  const path = join(dir, 'test.sqlite')
  const db = new DatabaseSync(path)
  t.after(() => {
    db.close()
    rmSync(dir, {recursive:true,force:true})
  })
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  const profiles = createProfiles(db)
  db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)').run('owner', 1, JSON.stringify(legacy))
  assert.ok(readFileSync(path + '-wal').includes('Tiết kiệm'))
  assert.equal(profiles.write('owner', data, 1), 2)
  assert.equal(statSync(path + '-wal').size, 0)
  assert.equal(readFileSync(path).includes('Tiết kiệm'), false)
  assert.deepEqual(profiles.read('owner'), {data, revision:2})
})

test('malformed encrypted records cannot masquerade as a missing or legacy record', t => {
  const {db,profiles} = setup(t)
  db.prepare('INSERT INTO finora_profiles VALUES (?, ?, ?)').run('owner', 2, JSON.stringify({vault:{},body:{}}))
  assert.throws(() => profiles.read('owner'), {status:500})
  assert.throws(() => profiles.write('owner', data, 2), {status:409})
})

test('only a strict canonical envelope is accepted, no plaintext fields or unknown versions', t => {
  const {profiles} = setup(t)
  for (const value of [
    null, [], legacy, {...legacy, demo:true}, {...data, email:'leak'},
    {...data, vault:null}, {...data, body:[]}, {...data, body:{...data.body, private:'leak'}},
    {...data, body:sealed(16, 1)}, {...data, body:{...data.body, iv:base64(11, 1)}},
    {...data, body:{...data.body, ct:'not ciphertext'}},
    ...[ {v:2}, {id:vault.id.slice(0,-2)}, {salt:base64(17, 1)}, {salt:base64(16, 255).replaceAll('/','_')},
      {id:'A'.repeat(21)+'B=='}, {recovery:null}, {password:sealed(47, 1)},
      {password:{...vault.password, plaintext:'leak'}}, {key:'leak'}
    ].map(fields => ({...data, vault:{...vault,...fields}}))
  ]) assert.throws(() => profiles.write('owner', value, 0), {status:400})
  for (const revision of [-1, '0', null, 1.1, Number.MAX_SAFE_INTEGER])
    assert.throws(() => profiles.write('owner', data, revision), {status:400})
  assert.deepEqual(profiles.read('owner'), {data:null, revision:0})
})

test('the encrypted payload boundary includes UTF-8 expansion, Base64 and an authentication tag', t => {
  const {profiles} = setup(t)
  const max = 5 * 1024 * 1024 * 3 + 16
  assert.throws(() => profiles.write('owner', {vault,body:sealed(max + 1, 1)}, 0), {status:400})
  assert.equal(profiles.write('owner', {vault,body:sealed(max, 1)}, 0), 1)
})
