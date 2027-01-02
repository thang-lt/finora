import {DatabaseSync, backup} from 'node:sqlite'
import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto'
import {createReadStream, createWriteStream, existsSync, mkdirSync, openSync, closeSync} from 'node:fs'
import {appendFile, link, mkdtemp, open, rename, rm} from 'node:fs/promises'
import {dirname, isAbsolute, join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Writable} from 'node:stream'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

function identity(db) {
  const row = db.prepare('SELECT database_id, generation FROM finora_system WHERE id=1').get()
  if (!row?.database_id || !row.generation) throw Error('Missing Finora identity')
  return row
}

export function ensureIdentity(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS finora_system (
    id INTEGER PRIMARY KEY CHECK(id=1),
    database_id TEXT NOT NULL UNIQUE,
    generation TEXT NOT NULL
  ) STRICT`)
  db.prepare('INSERT OR IGNORE INTO finora_system VALUES(1,?,?)').run(randomUUID(),randomUUID())
  return identity(db)
}

function inspect(path, fn, readOnly = true) {
  const db = new DatabaseSync(path, {readOnly})
  try { return fn(db) } finally { db.close() }
}

function checkIdentity(db, expected) {
  const row = identity(db)
  if (expected && row.database_id !== expected) throw Error('Unexpected Finora database ID')
  return row
}

function checkIntegrity(db) {
  if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()) throw Error('SQLite integrity check failed')
}

function settings(env) {
  const directory = env.FINORA_BACKUP_DIR
  const key = Buffer.from(env.FINORA_BACKUP_KEY || '', 'base64')
  if (!directory || !isAbsolute(directory) || key.length !== 32 ||
      key.toString('base64') !== env.FINORA_BACKUP_KEY) {
    throw Error('Set absolute FINORA_BACKUP_DIR and a 32-byte base64 FINORA_BACKUP_KEY')
  }
  return {directory, key}
}

export function guardDatabase(path, env) {
  if (env.NODE_ENV === 'production') {
    if (!isAbsolute(env.DATABASE_PATH || '') || !env.FINORA_DATABASE_ID)
      throw Error('Production requires absolute DATABASE_PATH and FINORA_DATABASE_ID')
    settings(env)
  }
  if (env.FINORA_DATABASE_ID) inspect(path, db => checkIdentity(db, env.FINORA_DATABASE_ID))
}

export function startBackups(db, env) {
  if (env.NODE_ENV !== 'production' && !env.FINORA_BACKUP_KEY && !env.FINORA_BACKUP_DIR) return
  const {directory} = settings(env)
  const {database_id} = checkIdentity(db, env.FINORA_DATABASE_ID)
  const path = db.location()
  if (!path) throw Error('Backup requires a persistent database')
  mkdirSync(directory, {recursive:true, mode:0o700})
  let running = false
  async function run() {
    if (running) return
    running = true
    try {
      // SQLite verification and VACUUM must not stall interactive API requests.
      await promisify(execFile)(process.execPath, [import.meta.filename,'backup'], {
        env:{...env,DATABASE_PATH:path,FINORA_DATABASE_ID:database_id}, windowsHide:true
      })
      console.log('Finora backup verified', new Date().toISOString())
    } catch (error) {
      console.error('Finora backup failed', error.code || 'check storage and configuration')
    } finally {
      running = false
    }
  }
  run()
  return setInterval(run, 3600000).unref()
}

function unused(path) {
  if (['','-wal','-shm','-journal'].some(suffix => existsSync(path + suffix)))
    throw Error('Choose a new database path without SQLite sidecars')
}

export function initialize(path, adopt = false) {
  if (!isAbsolute(path)) throw Error('Set an absolute DATABASE_PATH')
  if (adopt) {
    inspect(path, db => {
      db.prepare('SELECT user_id, revision, data FROM finora_profiles LIMIT 0').all()
      checkIntegrity(db)
    })
  } else {
    unused(path)
    mkdirSync(dirname(path), {recursive:true,mode:0o700})
    closeSync(openSync(path,'wx',0o600))
  }
  return inspect(path, ensureIdentity, false)
}

// No active sessions, short-lived codes or trial data in retained backups.
function scrub(db) {
  db.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON')
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
  for (const name of ['session','verification','finora_guest_sessions','finora_requests']) {
    if (table.get(name)) db.exec('DELETE FROM "' + name + '"')
  }
  db.exec('VACUUM')
  checkIntegrity(db)
}

// FDB1 | 12-byte nonce | ciphertext | 16-byte authentication tag
const magic = Buffer.from('FDB1')
async function decrypt(source, key, output) {
  const file = await open(source,'r')
  try {
    const {size} = await file.stat()
    const header = Buffer.alloc(16), tag = Buffer.alloc(16)
    if (size <= 32 || (await file.read(header,0,16,0)).bytesRead !== 16 ||
        !header.subarray(0,4).equals(magic) || (await file.read(tag,0,16,size-16)).bytesRead !== 16)
      throw Error('Invalid Finora database backup')
    const decipher = createDecipheriv('aes-256-gcm',key,header.subarray(4))
    decipher.setAAD(magic)
    decipher.setAuthTag(tag)
    await pipeline(file.createReadStream({start:16,end:size-17,autoClose:false}),decipher,output())
  } finally {
    await file.close()
  }
}

export async function backupDatabase(db, env) {
  const {directory,key} = settings(env)
  const {database_id} = checkIdentity(db,env.FINORA_DATABASE_ID)
  mkdirSync(directory,{recursive:true,mode:0o700})
  const stage = await mkdtemp(join(dirname(db.location()),'.finora-private-'))
  const copy = join(stage,'snapshot.sqlite')
  const stamp = new Date().toISOString().replaceAll(':','-')
  const destination = join(directory,'finora-' + stamp + '-' + randomUUID() + '.fdb')
  const partial = destination + '.partial'
  try {
    await backup(db,copy)
    inspect(copy, snapshot => {
      checkIdentity(snapshot,database_id)
      scrub(snapshot)
    }, false)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(magic)
    const output = createWriteStream(partial,{flags:'wx',mode:0o600})
    output.write(Buffer.concat([magic,iv]))
    await pipeline(createReadStream(copy),cipher,output)
    await appendFile(partial,cipher.getAuthTag(),{flush:true})
    await decrypt(partial,key,() => new Writable({write(chunk,encoding,done){done()}}))
    await rename(partial,destination)
    return destination
  } finally {
    await rm(stage,{recursive:true,force:true})
    await rm(partial,{force:true})
  }
}

export async function restoreDatabase(source, target, env) {
  if (!target || !isAbsolute(target) || !env.FINORA_DATABASE_ID)
    throw Error('Restore requires a new absolute destination path and FINORA_DATABASE_ID')
  const {key} = settings(env)
  unused(target)
  const stage = await mkdtemp(join(dirname(target),'.finora-restore-'))
  const copy = join(stage,'restore.sqlite')
  try {
    // Do not open partial, unauthenticated output with SQLite.
    await decrypt(source,key,() => createWriteStream(copy,{flags:'wx',mode:0o600}))
    const result = inspect(copy, db => {
      checkIdentity(db,env.FINORA_DATABASE_ID)
      scrub(db)
      db.prepare('UPDATE finora_system SET generation=? WHERE id=1').run(randomUUID())
      return identity(db)
    },false)
    unused(target)
    await link(copy,target) // atomic publication, cannot replace an existing database
    return result
  } finally {
    await rm(stage,{recursive:true,force:true})
  }
}

if (import.meta.main) {
  const [command,source,target] = process.argv.slice(2)
  const env = process.env
  const path = env.DATABASE_PATH || ''
  if (command === 'init' || command === 'adopt') {
    console.log('FINORA_DATABASE_ID=' + initialize(path,command === 'adopt').database_id)
  } else if (command === 'backup') {
    if (!isAbsolute(path) || !env.FINORA_DATABASE_ID)
      throw Error('Backup requires absolute DATABASE_PATH and FINORA_DATABASE_ID')
    const db = new DatabaseSync(path,{readOnly:true})
    try { console.log(await backupDatabase(db,env)) } finally { db.close() }
  } else if (command === 'restore') {
    console.log(await restoreDatabase(source,target,env))
  } else {
    throw Error('Use init, adopt, backup or restore source.fdb /new/path.sqlite')
  }
}
