import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProfiles } from './profiles.mjs'

test('SQLite retains a validated snapshot after reopening and rejects stale clients', t => {
  const dir = mkdtempSync(join(tmpdir(), 'finora-profile-'))
  const path = join(dir, 'test.sqlite')
  let db = new DatabaseSync(path)
  t.after(() => {
    if (db.isOpen) db.close()
    rmSync(dir, {recursive:true, force:true})
  })
  db.exec("CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  const first = createProfiles(db)
  const data = {version:1, demo:false, goals:{2026:500}, snapshots:[
    {month:'2026-01', items:[{id:'bank1', name:'Tiết kiệm', category:'bank', value:321}]}
  ]}
  assert.equal(first.write('owner', data, 0), 1)
  db.close()
  db = new DatabaseSync(path)
  const next = createProfiles(db)
  assert.deepEqual(next.read('owner'), {data,revision:1})
  assert.throws(() => next.write('owner', {...data, goals:{2026:0}}, 1), {status:400})
  assert.equal(next.write('owner', {...data, snapshots:[]}, 1), 2)
  assert.throws(() => next.write('owner', data, 1), {status:409})
  assert.deepEqual(next.read('owner').data.snapshots, [])
  db.exec("DELETE FROM user WHERE id='owner'")
  assert.equal(next.read('owner').data, null)
})
