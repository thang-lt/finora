// A revision protects the entire local profile, including its sync checkpoint.
(() => {
  'use strict'
  const codec = globalThis.StoragePFM
  const canSync = globalThis.location?.protocol !== 'file:'
  const changed = 'Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang trước khi lưu.'
  let key = 'current', viewer = null
  function account(id) { return 'account:' + id }
  async function open(userId = null) {
    if (!canSync) return read()
    viewer = userId
    // Move previously linked profiles out of the guest slot before decoding them.
    const linked = await access('readwrite', (record, put, store) => {
      const owner = record?.meta?.userId
      if (owner) {
        store.add(record, account(owner))
        put({raw:null, revision:record.revision + 1, meta:{}})
      }
      if (viewer) return store.getKey(account(viewer))
    }, 'current')
    key = linked?.result ? account(viewer) : 'current'
    return read()
  }
  let connection, fileRevision = 0, fileData

  function connect() {
    if (!connection) connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('finora', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('profile')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => {
          database.close()
          connection = null
        }
        resolve(database)
      }
    }).catch(error => {
      connection = null
      throw error
    })
    return connection
  }

  // Read and compare inside the same transaction as the write, even across tabs.
  async function access(mode, action, slot = key) {
    const database = await connect()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('profile', mode)
      const store = transaction.objectStore('profile')
      const request = store.get(slot)
      let result, failure
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure || transaction.error || new Error('Không thể lưu dữ liệu.'))
      request.onsuccess = () => {
        try {
          const row = request.result
          if (row?.meta?.userId && slot !== account(row.meta.userId) && slot !== 'current')
            throw new Error(changed)
          result = action(row, record => store.put(record, slot), store)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  }

  function decode(record) {
    return { data: record.raw === null ? null : codec.fromJSON(record.raw), revision: record.revision }
  }

  async function read() {
    if (!canSync) {
      const data = codec.load()
      const raw = data && codec.toJSON(data)
      if (fileData !== raw) {
        fileData = raw
        fileRevision++
      }
      return { data, revision: fileRevision }
    }
    return access('readwrite', (record, put) => {
      if (!record) {
        // Keep the old key intact. A failed validation aborts the migration.
        const data = codec.load()
        record = { raw: data && codec.toJSON(data), revision: 0, meta: {} }
        put(record)
      }
      return decode(record)
    })
  }

  async function write(data, expected, meta) {
    const raw = codec.toJSON(data)
    if (!canSync) {
      if (meta !== undefined) throw new Error('Đồng bộ cần phiên bản web của Finora.')
      if (expected !== null && (await read()).revision !== expected) throw new Error(changed)
      codec.save(data)
      fileData = raw
      return ++fileRevision
    }
    const binding = meta?.userId && key === 'current'
    if (meta?.userId && meta.userId !== viewer) throw new Error(changed)
    const result = await access('readwrite', (record, put, store) => {
      if (expected === null) {
        // Explicit recovery must not overwrite a valid profile restored by another tab.
        if (record) {
          let valid = true
          try { decode(record) } catch { valid = false }
          if (valid) throw new Error(changed)
        }
      } else if (!record || record.revision !== expected) throw new Error(changed)
      const revision = (record?.revision ?? 0) + 1
      const next = { raw, revision, meta: meta ?? record?.meta ?? {} }
      if (binding) {
        store.add(next, account(viewer))
        put({raw:null, revision, meta:{}})
      } else put(next)
      return revision
    })
    if (binding) key = account(viewer)
    return result
  }

  async function recover() {
    const legacy = () => localStorage.getItem(codec.key)
    return canSync ? access('readonly', record => record ? record.raw : legacy()) : legacy()
  }

  globalThis.LocalPFM = Object.freeze({
    canSync, open, read, recover,
    save: (data, expected) => write(data, expected),
    commit: write,
    meta: async () => canSync ? access('readonly', record => record?.meta ?? {}) : {}
  })
})()
