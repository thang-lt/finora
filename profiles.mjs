import './storage.js'

const codec = globalThis.StoragePFM

function failure(status, message) {
  return Object.assign(new Error(message), {status})
}

export function createProfiles(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS finora_profiles (
      user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK (revision > 0),
      data TEXT NOT NULL CHECK (json_valid(data))
    ) STRICT
  `)
  const select = db.prepare('SELECT revision, data FROM finora_profiles WHERE user_id = ?')
  const insert = db.prepare(`
    INSERT INTO finora_profiles(user_id, data, revision) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO NOTHING RETURNING revision
  `)
  const update = db.prepare(`
    UPDATE finora_profiles SET data = ?, revision = revision + 1
    WHERE user_id = ? AND revision = ? RETURNING revision
  `)

  function read(userId) {
    const row = select.get(userId)
    return row ? {data: codec.fromJSON(row.data), revision: row.revision} : {data: null, revision: 0}
  }

  function write(userId, data, expectedRevision) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || data?.demo !== false)
      throw failure(400, 'Hồ sơ hoặc phiên bản không hợp lệ.')
    let raw
    try {
      raw = codec.toJSON(data)
    } catch {
      throw failure(400, 'Dữ liệu Finora không hợp lệ.')
    }
    // Compare and write in the same statement, even with concurrent clients.
    const row = expectedRevision === 0
      ? insert.get(userId, raw)
      : update.get(raw, userId, expectedRevision)
    if (!row) throw failure(409, 'Dữ liệu đã thay đổi. Hãy đồng bộ lại.')
    return row.revision
  }

  return {read, write}
}
