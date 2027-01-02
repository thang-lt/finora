import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import {backupDatabase,restoreDatabase,guardDatabase,initialize,startBackups} from './safety.mjs'
import {createOnlineStore} from './online-db.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'finora-safety-'))
  const path = join(dir,'primary.sqlite')
  const {database_id,generation} = initialize(path)
  const env = {...process.env,NODE_ENV:'production',DATABASE_PATH:path,FINORA_DATABASE_ID:database_id,
    FINORA_BACKUP_DIR:join(dir,'backups'),FINORA_BACKUP_KEY:randomBytes(32).toString('base64')}
  const db = new DatabaseSync(path)
  t.after(() => {
    if (db.isOpen) db.close()
    rmSync(dir,{recursive:true,force:true})
  })
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE finora_profiles(user_id TEXT, revision INTEGER, data TEXT);
    INSERT INTO finora_profiles VALUES ('owner',3,'synthetic profile');
    CREATE TABLE session(id TEXT);
    INSERT INTO session VALUES('secret session');
    CREATE TABLE finora_guest_sessions(token TEXT);
    INSERT INTO finora_guest_sessions VALUES ('expired guest');`)
  return {env,db,dir,path,generation}
}

test('production refuses missing or mismatched identity, init will not overwrite, adopt preserves records',t=>{
  const {path,db,env,dir} = fixture(t)
  guardDatabase(path,env)
  assert.throws(()=>initialize(path))
  assert.throws(()=>guardDatabase(path,{...env,FINORA_DATABASE_ID:'wrong'}))
  assert.throws(()=>guardDatabase(path,{...env,FINORA_BACKUP_KEY:'short'}))
  assert.throws(()=>guardDatabase(path,{...env,DATABASE_PATH:''}))
  const missing = join(dir,'missing.sqlite')
  assert.throws(()=>guardDatabase(missing,{...env,DATABASE_PATH:missing}))
  assert.equal(existsSync(missing),false)
  db.exec('DROP TABLE finora_system')
  db.close()
  const adopted = initialize(path,true)
  guardDatabase(path,{...env,FINORA_DATABASE_ID:adopted.database_id})
  const check = new DatabaseSync(path)
  try {assert.equal(check.prepare('SELECT revision FROM finora_profiles').get().revision,3)}
  finally {check.close()}
})

test('authenticated online snapshot restores WAL data without sessions or guests and rotates generation',async t=>{
  const {path,db,env,dir,generation} = fixture(t)
  const file = await backupDatabase(db,env)
  db.exec('UPDATE finora_profiles SET revision=4')
  const bytes = readFileSync(file)
  assert.equal(bytes.includes('synthetic profile'),false)
  const dest = join(dir,'restored.sqlite')
  await assert.rejects(restoreDatabase(file,path,env))
  await assert.rejects(restoreDatabase(file,dest,{...env,FINORA_BACKUP_KEY:randomBytes(32).toString('base64')}))
  await assert.rejects(restoreDatabase(file,dest,{...env,FINORA_DATABASE_ID:'another'}))
  assert.equal(existsSync(dest),false)
  const restored = await restoreDatabase(file,dest,env)
  assert.notEqual(restored.generation,generation)
  guardDatabase(dest,{...env,DATABASE_PATH:dest})
  const copy = new DatabaseSync(dest)
  try {
    assert.equal(copy.prepare('SELECT revision FROM finora_profiles').get().revision,3)
    for (const table of ['session','finora_guest_sessions']) {
      assert.equal(copy.prepare('SELECT * FROM '+table).get(),undefined)
      assert.ok(db.prepare('SELECT * FROM '+table).get())
    }
  } finally {copy.close()}
  bytes[bytes.length-1] ^= 1
  writeFileSync(file,bytes)
  const failed = join(dir,'failed.sqlite')
  await assert.rejects(restoreDatabase(file,failed,env))
  assert.equal(existsSync(failed),false)
  assert.equal(readdirSync(dir).some(s=>s.startsWith('.finora-')),false)
})

test('scheduled backup publishes only verified ciphertext in an independent process',async t=>{
  const {db,env} = fixture(t)
  clearInterval(startBackups(db,env))
  for(let retry=0;retry<100;retry++) {
    if(readdirSync(env.FINORA_BACKUP_DIR).some(s=>s.endsWith('.fdb'))) return
    await sleep(50)
  }
  assert.fail('No archive created')
})

test('restoring the same revision invalidates previous commit IDs and retains annual history',async t=>{
  const {db,env,dir,generation} = fixture(t)
  db.exec("DROP TABLE finora_profiles; DROP TABLE finora_guest_sessions; CREATE TABLE user(id TEXT PRIMARY KEY); INSERT INTO user VALUES('owner')")
  const store = createOnlineStore(db,true,generation)
  const b64 = n => Buffer.alloc(n,7).toString('base64')
  const body = {iv:b64(12),ct:b64(48)}
  const data = {format:2,vault:{v:1,id:b64(16),salt:b64(16),password:body,recovery:body},
    body,years:{2026:{revision:1,body}}}
  const old = store.save('owner',{expectedRevision:0,data})
  const next = {...data,years:{}}
  const current = store.save('owner',{expectedRevision:1,expectedCommitId:old.commitId,data:next})
  const dest = join(dir,'restore.sqlite')
  const restored = await restoreDatabase(await backupDatabase(db,env),dest,env)
  const copy = new DatabaseSync(dest)
  try {
    const migrated = createOnlineStore(copy,true,restored.generation)
    assert.deepEqual(migrated.history('owner',1).data,data)
    const {row,commitId} = migrated.read('owner')
    assert.equal(row.revision,current.revision)
    assert.notEqual(commitId,current.commitId)
    assert.throws(()=>migrated.save('owner',{expectedRevision:2,expectedCommitId:current.commitId,data:next}),{status:409})
    assert.equal(migrated.save('owner',{expectedRevision:2,expectedCommitId:commitId,data:next}).revision,3)
  } finally {copy.close()}
})
