import {createHash,randomBytes} from 'node:crypto'
import {createProfiles,sealed} from './profiles.mjs'

const day = 86400000
const digest = text => createHash('sha256').update(text).digest('hex')
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const positive = n => Number.isSafeInteger(n) && n > 0
function check(condition,status=400) {
  if (!condition) throw Object.assign(Error('Invalid request'),{status})
}

function transaction(db, action, write = false) {
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

export function createOnlineStore(db, authenticated, generation) {
  db.exec('PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON')
  const profiles = transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS finora_migrations (
      version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL
    ) STRICT`)
    const current = db.prepare('SELECT max(version) AS version FROM finora_migrations').get().version
    if (current > 1) throw Error('Unsupported Finora schema')
    db.exec(`CREATE TABLE IF NOT EXISTS finora_guest_sessions (
      token_hash TEXT PRIMARY KEY,
      revision INTEGER NOT NULL CHECK(revision>0),
      expires_at INTEGER NOT NULL,
      body TEXT NOT NULL CHECK(json_valid(body))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS guest_expiry ON finora_guest_sessions(expires_at)`)
    if (!authenticated) return null
    const repository = createProfiles(db)
    if (!current) {
      db.exec(`CREATE TABLE finora_commits (
        user_id TEXT NOT NULL REFERENCES finora_profiles(user_id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, time INTEGER NOT NULL,
        header TEXT NOT NULL CHECK(json_valid(header)),
        PRIMARY KEY(user_id,revision)
      ) STRICT;
      CREATE INDEX commit_expiry ON finora_commits(time);
      CREATE TABLE finora_year_versions (
        user_id TEXT NOT NULL, year INTEGER NOT NULL, revision INTEGER NOT NULL,
        last_revision INTEGER NOT NULL CHECK(last_revision>=revision),
        encrypted_data TEXT NOT NULL CHECK(json_valid(encrypted_data)),
        PRIMARY KEY(user_id,year,revision),
        FOREIGN KEY(user_id,last_revision) REFERENCES finora_commits(user_id,revision) ON DELETE CASCADE
      ) STRICT;
      CREATE INDEX archive_ranges ON finora_year_versions(user_id,last_revision);
      CREATE TABLE finora_requests (
        user_id TEXT NOT NULL REFERENCES finora_profiles(user_id) ON DELETE CASCADE,
        request_id TEXT NOT NULL, fingerprint TEXT NOT NULL, revision INTEGER NOT NULL,
        commit_id TEXT NOT NULL, time INTEGER NOT NULL,
        PRIMARY KEY(user_id,request_id)
      ) STRICT;
      CREATE INDEX request_expiry ON finora_requests(time)`)
      db.prepare('INSERT INTO finora_migrations VALUES(1,?)').run(Date.now())
    }
    return repository
  },true)

  function cleanup(now = Date.now()) {
    db.prepare('DELETE FROM finora_guest_sessions WHERE expires_at<=?').run(now)
    if (profiles) {
      db.prepare('DELETE FROM finora_commits WHERE time<=?').run(now - 30*day)
      db.prepare('DELETE FROM finora_requests WHERE time<=?').run(now - day)
    }
  }

  function guest(token, now = Date.now()) {
    const row = db.prepare(`SELECT body,revision,expires_at AS expiresAt FROM finora_guest_sessions
      WHERE token_hash=? AND expires_at>?`).get(digest(token),now)
    return row ? {...row,body:JSON.parse(row.body)} : null
  }

  function saveGuest(token, payload, now = Date.now()) {
    const {body,expectedRevision} = payload ?? {}
    check((expectedRevision===0 || positive(expectedRevision)) &&
      sealed(body,17,1024*1024+16) && Object.keys(payload).length===2)
    const raw = JSON.stringify(body)
    if (!expectedRevision) {
      check(!guest(token,now),409)
      const issued = randomBytes(32).toString('base64url')
      db.prepare('INSERT INTO finora_guest_sessions VALUES (?,1,?,?)').run(digest(issued),now+day,raw)
      return {token:issued,revision:1,expiresAt:now+day}
    }
    const updated = db.prepare(`UPDATE finora_guest_sessions SET revision=revision+1, body=?
      WHERE token_hash=? AND revision=? AND expires_at>? RETURNING revision,expires_at AS expiresAt`)
      .get(raw,digest(token),expectedRevision,now)
    check(updated,409)
    return updated
  }

  // A revision number can be re-used after a restore. Bind the precondition
  // to this database generation and the exact current sealed manifest.
  function commitId(userId,row) {
    return digest(JSON.stringify([generation,userId,row?.revision,row?.data]))
  }
  const header = id => db.prepare('SELECT revision,data FROM finora_profiles WHERE user_id=?').get(id)
  function read(id,since) {
    return transaction(db,() => ({row:profiles.read(id,since),commitId:commitId(id,header(id))}))
  }

  function save(id,payload,token) {
    const {data,expectedRevision,guestRevision,requestId,expectedCommitId} = payload ?? {}
    check(payload && Object.hasOwn(payload,'data') && Object.hasOwn(payload,'expectedRevision') &&
      Object.keys(payload).every(key => ['data','expectedRevision','guestRevision','requestId','expectedCommitId'].includes(key)))
    if (requestId!==undefined) check(typeof requestId==='string' && uuid.test(requestId))
    if (guestRevision!==undefined) check(positive(guestRevision) && data?.format===2)
    const fingerprint = requestId && digest(JSON.stringify(payload))
    let migrated = false
    const result = transaction(db,() => {
      const now = Date.now()
      if (requestId) {
        const prior = db.prepare('SELECT * FROM finora_requests WHERE user_id=? AND request_id=?').get(id,requestId)
        if (prior) {
          check(prior.fingerprint===fingerprint,409)
          return {revision:prior.revision,commitId:prior.commit_id}
        }
      }
      const old = header(id)
      if (expectedCommitId!==undefined || (old && data?.format===2))
        check(expectedCommitId===commitId(id,old),409)
      if (guestRevision!==undefined) {
        const deletion = db.prepare(`DELETE FROM finora_guest_sessions
          WHERE token_hash=? AND revision=? AND expires_at>?`).run(digest(token),guestRevision,now)
        check(deletion.changes===1,409)
      }
      if (old) {
        const previous = JSON.parse(old.data)
        migrated = !previous.vault
        // Never retain unencrypted legacy data. Archive only replaced years.
        if (!migrated) {
          db.prepare('INSERT INTO finora_commits VALUES(?,?,?,?)').run(id,old.revision,now,old.data)
          if (previous.format===2 && data?.format===2 && data.years) {
            db.prepare(`INSERT INTO finora_year_versions
              SELECT user_id,year,revision,?,encrypted_data FROM finora_years
              WHERE user_id=? AND year IN (SELECT key FROM json_each(?))`)
              .run(old.revision,id,JSON.stringify(data.years))
          }
        }
      }
      const revision = profiles.write(id,data,expectedRevision)
      const commit = commitId(id,header(id))
      if (requestId) db.prepare('INSERT INTO finora_requests VALUES(?,?,?,?,?,?)')
        .run(id,requestId,fingerprint,revision,commit,now)
      return {revision,commitId:commit}
    },true)
    if (migrated) profiles.checkpoint()
    return result
  }

  function history(id,revision) {
    const cutoff = Date.now() - 30*day
    if (!revision) return db.prepare(`SELECT revision,time FROM finora_commits
      WHERE user_id=? AND time>? ORDER BY revision DESC`).all(id,cutoff)
    check(positive(revision))
    return transaction(db,() => {
      const old = db.prepare('SELECT header FROM finora_commits WHERE user_id=? AND revision=? AND time>?')
        .get(id,revision,cutoff)
      check(old,404)
      const data = JSON.parse(old.header)
      if (data.format!==2) return {revision,data}
      data.years = {}
      const rows = db.prepare(`SELECT year,revision,encrypted_data FROM finora_years WHERE user_id=? AND revision<=?
        UNION ALL SELECT year,revision,encrypted_data FROM finora_year_versions
        WHERE user_id=? AND ? BETWEEN revision AND last_revision`).all(id,revision,id,revision)
      for (const row of rows) data.years[row.year]={revision:row.revision,body:JSON.parse(row.encrypted_data)}
      return {revision,data}
    })
  }
  return {guest,saveGuest,read,save,history,cleanup}
}

export function guestCookie(req,secure) {
  const tab = req.headers['x-finora-guest']
  check(!tab || uuid.test(tab))
  const name = (secure?'__Host-':'')+'finora_guest'+(tab?'-'+tab:'')
  const cookie = req.headers.cookie?.split(/;\s*/).find(pair=>pair.startsWith(name+'='))
  const token = cookie?.slice(name.length+1) || ''
  const set = value => name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+
    (value?86400:0)+(secure?'; Secure':'')
  return {token,set}
}
