// One active profile per tab. The guest slot is never an account fallback.
(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')
  const codec = globalThis.StoragePFM
  const canSync = globalThis.location?.protocol !== 'file:'
  const changed = t("Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang trước khi lưu.")
  const lifetime = 30 * 86400000
  const account = id => 'account:' + id
  const fileHistory = codec.key + '.history'
  const fileDemo = codec.key + '.demo'
  let key = 'current', viewer = null
  const empty = () => ({raw:null, revision:0, meta:{}, history:[]})

  async function open(userId = null) {
    if (!canSync) return read()
    viewer = userId
    key = viewer ? account(viewer) : 'current'
    await access('readwrite', (record, put, store) => {
      // Migrate v1 linked profiles before exposing the guest slot.
      if (record?.meta?.userId) {
        store.add(record, account(record.meta.userId))
        put({...empty(), revision:record.revision + 1})
      } else if (!record) {
        const raw = localStorage.getItem(codec.key)
        if (raw !== null) put({...empty(), raw})
      }
    }, 'current', false, true)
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
  async function access(mode, action, slot = key, includeGuest = false, migrating = false) {
    const database = await connect()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('profile', mode)
      const store = transaction.objectStore('profile')
      const guestRequest = includeGuest && store.get('current')
      const request = store.get(slot)
      let result, failure
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure || transaction.error || new Error(t("Không thể lưu dữ liệu.")))
      request.onsuccess = () => {
        try {
          const row = request.result
          if (row?.meta?.userId && slot !== account(row.meta.userId) && !migrating)
            throw new Error(changed)
          result = action(row, record => store.put(record, slot), store, guestRequest?.result)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  }

  function decode(record) {
    return {data:record.raw === null ? null : codec.fromJSON(record.raw), revision:record.revision}
  }

  function retain(row, store) {
    const cutoff = Date.now() - lifetime
    row.history = (row.history || []).filter(entry => {
      if (entry.time > cutoff) return true
      if (store) store.delete(entry.id)
      return false
    })
  }

  function archive(row, store, raw, label) {
    if (!raw) return
    const data = codec.fromJSON(raw)
    const time = Date.now()
    const id = 'version:' + key + ':' + row.revision + ':' + time + ':' + row.history.length
    const entry = {id, time, label, months:data.snapshots.length, goals:Object.keys(data.goals).length}
    if (store) store.add(raw, id)
    else entry.raw = raw
    row.history.unshift(entry)
    return id
  }

  function fileVersions() {
    const row = {history:JSON.parse(localStorage.getItem(fileHistory) || '[]')}
    const before = row.history.length
    retain(row)
    if (before !== row.history.length) localStorage.setItem(fileHistory, JSON.stringify(row.history))
    return row.history
  }

  async function read() {
    if (!canSync) {
      let data = codec.load()
      if (data?.demo) {
        localStorage.setItem(fileDemo, codec.toJSON(data))
        data = {version:1,demo:false,goals:{},snapshots:[]}
        codec.save(data)
      }
      const raw = data && codec.toJSON(data)
      if (fileData !== raw) {
        fileData = raw
        fileRevision++
      }
      return {data, revision:fileRevision}
    }
    return access('readwrite', (record, put, store) => {
      const row = record || empty()
      const before = row.history?.length || 0
      retain(row, store)
      let migrated = false
      const current = decode(row)
      if (current.data?.demo) {
        row.demoRaw = row.raw
        row.raw = null
        row.revision++
        migrated = true
      }
      if (!record || migrated || before !== row.history.length) put(row)
      return migrated ? decode(row) : current
    })
  }

  function upgradeDemoStocks(data) {
    if (!data.demo) return data
    let changed = false
    const snapshots = data.snapshots.map(snapshot => {
      const {items} = snapshot
      const legacy = items.find(item => item.id === 'stocks' && item.category === 'stock' &&
        ['Danh mục cổ phiếu', 'Stock portfolio'].includes(item.name))
      if (!legacy || items.some(item => item.id === 'hpg' || item.id === 'vic')) return snapshot

      changed = true
      const hpg = {...legacy, id:'hpg', name:'HPG'}
      const stocks = [hpg]
      if (legacy.pricing?.quantity === '5000' && legacy.pricing.unit === 'share') {
        const {unitPrice} = legacy.pricing
        hpg.value = 3000 * unitPrice
        hpg.pricing = {...legacy.pricing, quantity:'3000'}
        stocks.push({...hpg, id:'vic', name:'VIC', value:2000 * unitPrice,
          pricing:{...legacy.pricing, quantity:'2000'}})
      }
      return {...snapshot, items:items.flatMap(item => item === legacy ? stocks : [item])}
    })
    return changed ? {...data, snapshots} : data
  }

  function loadDemo(raw, write) {
    if (!raw) return PFM.sample()
    const saved = codec.fromJSON(raw)
    const upgraded = upgradeDemoStocks(saved)
    if (upgraded !== saved) write(codec.toJSON(upgraded))
    return upgraded
  }

  async function demo(data) {
    if (data && !data.demo) throw new Error(t("Chỉ lưu dữ liệu mẫu ở đây."))
    const raw = data && codec.toJSON(data)
    if (!canSync) {
      if (raw) {
        localStorage.setItem(fileDemo, raw)
        return codec.fromJSON(raw)
      }
      return loadDemo(localStorage.getItem(fileDemo), demoRaw => localStorage.setItem(fileDemo, demoRaw))
    }
    return access('readwrite', (row, put) => {
      if (!row) throw new Error(changed)
      if (raw) {
        put({...row, demoRaw:raw})
        return data
      }
      return loadDemo(row.demoRaw, demoRaw => put({...row, demoRaw}))
    })
  }

  async function history() {
    const list = canSync ? await access('readonly', row => row?.history || []) : fileVersions()
    return list.filter(item => item.time > Date.now() - lifetime).map(({raw,...item}) => item)
  }

  async function restore(id) {
    if (!canSync) return codec.fromJSON(fileVersions().find(item => item.id === id)?.raw)
    const request = await access('readonly', (row, put, store) => {
      if (!row?.history?.some(item => item.id === id && item.time > Date.now() - lifetime))
        throw new Error(t("Bản sao đã hết hạn hoặc không thuộc hồ sơ này."))
      return store.get(id)
    })
    return codec.fromJSON(request.result)
  }

  async function write(data, expected, {meta, label = 'Trước khi đồng bộ', guestRevision, receipt, cloud} = {}) {
    const raw = codec.toJSON(data)
    if (data.demo) throw new Error(t("Hãy lưu bản mẫu riêng."))
    if (!canSync) {
      if (meta !== undefined) throw new Error(t("Đồng bộ cần phiên bản web của Finora."))
      if (expected !== null && (await read()).revision !== expected) throw new Error(changed)
      if (fileData && fileData !== raw) {
        const row = {history:fileVersions(), revision:fileRevision}
        const id = archive(row, null, fileData, label)
        if (receipt) receipt.id = id
        localStorage.setItem(fileHistory, JSON.stringify(row.history))
      }
      codec.save(data)
      fileData = raw
      return ++fileRevision
    }
    if (meta?.userId && meta.userId !== viewer) throw new Error(changed)
    return access('readwrite', (record, put, store, guest) => {
      if (expected === null) {
        if (record) {
          let valid = true
          try { decode(record) } catch { valid = false }
          if (valid) throw new Error(changed)
        }
      } else if (!record || record.revision !== expected) throw new Error(changed)
      const row = record || empty()
      retain(row, store)
      if (cloud) {
        const previous = codec.toJSON(cloud)
        if (previous !== row.raw && previous !== raw)
          archive(row, store, previous, 'Bản máy chủ trước khi đồng bộ')
      }
      if (expected !== null && row.raw !== raw) {
        const id = archive(row, store, row.raw, label)
        if (receipt) receipt.id = id
      }
      if (guestRevision !== undefined) {
        if (!viewer || !guest || guest.revision !== guestRevision || guest.meta?.userId ||
            !guest.raw || decode(guest).data.demo) throw new Error(changed)
        retain(guest, store)
        archive(row, store, guest.raw, 'Hồ sơ khách trước khi chuyển')
        row.history.push(...guest.history)
        store.put({...empty(), revision:guest.revision + 1, demoRaw:guest.demoRaw}, 'current')
      }
      const revision = row.revision + 1
      put({...row, raw, revision, meta:meta ?? row.meta})
      return revision
    }, key, guestRevision !== undefined)
  }

  async function guest() {
    if (!viewer) return null
    return access('readonly', row => {
      if (!row?.raw || row.meta?.userId) return null
      const record = decode(row)
      return record.data.demo ? null : record
    }, 'current')
  }

  async function recover() {
    return canSync ? access('readonly', row => row?.raw ?? null) : localStorage.getItem(codec.key)
  }

  globalThis.LocalPFM = Object.freeze({
    canSync, open, read, recover, demo, history, restore, guest,
    save: (data, expected, label = 'Trước khi chỉnh sửa', receipt) => write(data, expected, {label, receipt}),
    moveGuest: (data, expected, guestRevision) => write(data, expected, {label:'Trước khi chuyển dữ liệu khách', guestRevision}),
    commit: (data, expected, meta, cloud) => write(data, expected, {meta, cloud}),
    meta: async () => canSync ? access('readonly', row => row?.meta ?? {}) : {}
  })
})()
