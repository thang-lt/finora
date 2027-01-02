import './storage.js'

const codec = globalThis.StoragePFM

// storage.js permits 5 Mi UTF-16 code units. UTF-8 needs at most three
// bytes per unit. AES-GCM appends a 16-byte tag, then the client uses Base64.
const maxCiphertext = 5 * 1024 * 1024 * 3 + 16
export const maxRequestBytes = 21 * 1024 * 1024 // includes the annual index and packet overhead

function exact(value, fields) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
}

function base64(value, min, max = min) {
  if (typeof value !== 'string' || value.length % 4 || value.length > 4 * Math.ceil(max / 3))
    return false
  // Buffer.from alone silently accepts malformed, unpadded and URL-safe input.
  const bytes = Buffer.from(value, 'base64')
  return bytes.length >= min && bytes.length <= max && bytes.toString('base64') === value
}

export function sealed(value, min, max) {
  return exact(value, ['iv','ct']) && base64(value.iv, 12) && base64(value.ct, min, max)
}

// The server checks only the wire format. Authentication and financial
// schema validation happen on the unlocked client, including after migration.
function encrypted(data) {
  if (!exact(data, ['vault','body'])) return false
  const {vault, body} = data
  return exact(vault, ['v','id','salt','password','recovery']) && vault.v === 1 &&
    base64(vault.id, 16) && base64(vault.salt, 16) &&
    sealed(vault.password, 48) && sealed(vault.recovery, 48) &&
    sealed(body, 17, maxCiphertext)
}

function failure(status, message) {
  return Object.assign(new Error(message), {status})
}

export function createProfiles(db) {
  db.exec(`
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS finora_profiles (
      user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK (revision > 0),
      data TEXT NOT NULL CHECK (json_valid(data))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS finora_years (
      user_id TEXT NOT NULL REFERENCES finora_profiles(user_id) ON DELETE CASCADE,
      year INTEGER NOT NULL CHECK(year BETWEEN 1900 AND 9999),
      revision INTEGER NOT NULL CHECK(revision > 0),
      encrypted_data TEXT NOT NULL CHECK(json_valid(encrypted_data)),
      PRIMARY KEY(user_id, year)
    ) STRICT
  `)
  const select = db.prepare('SELECT revision, data FROM finora_profiles WHERE user_id = ?')
  const insert = db.prepare(`
    INSERT INTO finora_profiles(user_id, data, revision) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO NOTHING RETURNING revision
  `)
  const update = db.prepare(`
    UPDATE finora_profiles SET data = ?, revision = revision + 1
    WHERE user_id = ? AND revision = ? AND json_extract(data, '$.vault.id') = ?
      AND (json_type(data,'$.format') IS NULL OR json_extract(?,'$.format') = 2)
    RETURNING revision
  `)
  const migrate = db.prepare(`
    UPDATE finora_profiles SET data = ?, revision = revision + 1
    WHERE user_id = ? AND revision = ? AND json_type(data, '$.vault') IS NULL
      AND json_extract(data, '$.version') = 1 AND json_type(data, '$.demo') = 'false'
    RETURNING revision
  `)

  // Old plaintext can survive in the WAL even after secure_delete. Do not
  // report a committed migration as failed if another reader pins the log.
  function checkpoint() {
    try {
      if (!db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy) return
    } catch {}
    console.warn('Finora: SQLite checkpoint pending after migration.')
  }

  const list = db.prepare(`SELECT year, revision,
    CASE WHEN revision > ? THEN encrypted_data END AS packet
    FROM finora_years WHERE user_id = ?`)
  const remove = db.prepare('DELETE FROM finora_years WHERE user_id = ? AND year = ?')
  const save = db.prepare(`INSERT INTO finora_years VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id,year) DO UPDATE SET revision=excluded.revision,
    encrypted_data=excluded.encrypted_data`)
  const size = db.prepare('SELECT sum(length(encrypted_data)) AS bytes FROM finora_years WHERE user_id=?')

  function read(userId, since = 0) {
    const row = select.get(userId)
    if (!row) return {data:null, revision:0}
    const data = JSON.parse(row.data)
    if (data.format === 2 && encrypted({vault:data.vault,body:data.body})) {
      data.years = {}
      const after = Number.isSafeInteger(since) && since <= row.revision ? since : 0
      for (const {year,revision,packet} of list.all(after,userId))
        data.years[year] = packet ? {revision,body:JSON.parse(packet)} : {revision}
      return {data,revision:row.revision}
    }
    if (encrypted(data)) return {data, revision:row.revision}
    // Read-only compatibility for a signed-in owner converting an old profile.
    if (data?.version === 1 && data.demo === false)
      return {data:codec.fromJSON(row.data), revision:row.revision}
    throw failure(500, 'Hồ sơ lưu trữ không hợp lệ.')
  }

  function write(userId, data, expectedRevision) {
    if (data?.format !== 2) return writeHeader(userId,data,expectedRevision)
    const {vault,body,years} = data
    const invalid = failure(400, 'Invalid annual profile')
    if (!exact(data,['format','vault','body','years']) || !encrypted({vault,body}) ||
        !years || typeof years !== 'object' || Array.isArray(years)) throw invalid
    const entries = Object.entries(years)
    for (const [year,part] of entries) {
      if (!/^(19\d\d|[2-9]\d{3})$/.test(year) || (part !== null &&
          (!exact(part,['revision','body']) || !Number.isSafeInteger(part.revision) ||
          !sealed(part.body,17,maxCiphertext)))) throw invalid
    }
    // The authenticated index, replacements and deletions commit together.
    db.exec('SAVEPOINT annual')
    let migrated = false, revision
    try {
      const previous = select.get(userId)
      migrated = !!previous && !JSON.parse(previous.data).vault
      revision = writeHeader(userId,{vault,body},expectedRevision,true)
      for (const [year,part] of entries) {
        if (part === null) remove.run(userId,Number(year))
        else {
          if (part.revision !== revision) throw invalid
          save.run(userId,Number(year),revision,JSON.stringify(part.body))
        }
      }
      if (size.get(userId).bytes + body.ct.length > maxRequestBytes) throw failure(413,'Too large')
      db.exec('RELEASE annual')
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK TO annual; RELEASE annual')
      throw error
    }
    if (migrated && !db.isTransaction) checkpoint()
    return revision
  }

  function writeHeader(userId, data, expectedRevision, annual = false) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        expectedRevision === Number.MAX_SAFE_INTEGER || !encrypted(data))
      throw failure(400, 'Hồ sơ hoặc phiên bản không hợp lệ.')
    const raw = JSON.stringify(annual ? {...data,format:2} : data)
    // Compare and write in the same statement, even with concurrent clients.
    let row = expectedRevision === 0
      ? insert.get(userId, raw)
      : update.get(raw, userId, expectedRevision, data.vault.id, raw)
    if (!row && expectedRevision !== 0) {
      row = migrate.get(raw, userId, expectedRevision)
      if (row && !annual && !db.isTransaction) checkpoint()
    }
    if (!row) throw failure(409, 'Dữ liệu đã thay đổi. Hãy đồng bộ lại.')
    return row.revision
  }

  return {read, write, checkpoint}
}
