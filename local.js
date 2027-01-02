// One active profile per tab. The guest slot is never an account fallback.
(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')
  const codec = globalThis.StoragePFM
  const canSync = globalThis.location?.protocol !== 'file:'
  const changed = t("Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang trước khi lưu.")
  const lifetime = 30 * 86400000
  const account = id => 'account:' + id
  const deviceId = 'local-only:device'
  const fileHistory = codec.key + '.history'
  const fileDemo = codec.key + '.demo'
  let key = 'current', viewer = null
  const empty = () => ({raw:null, revision:0, meta:{}, history:[]})
  const draftMarker = 'finora:sealed:1:'

  function drafts(scope) {
    const prefix = 'finora.draft.v1:' + encodeURIComponent(scope) + ':'
    const id = scope.replace(/^demo:/, '').slice('account:'.length)
    const secure = /^(demo:)?account:/.test(scope)
    if (secure && (!id || viewer !== id)) throw new Error(changed)
    if (!secure && viewer) throw new Error(changed)
    async function encode(name, raw) {
      if (!name.startsWith(prefix)) throw new Error(changed)
      if (!secure) {
        if (canSync && await localHeader()) throw new Error(changed)
        return raw
      }
      const sealed = await VaultPFM.box(id).seal(raw, name)
      return draftMarker + JSON.stringify(sealed)
    }
    async function decode(name, stored) {
      if (!name.startsWith(prefix)) throw new Error(changed)
      if (!secure) return stored
      if (!stored.startsWith(draftMarker)) throw new Error(changed)
      return VaultPFM.box(id).open(JSON.parse(stored.slice(draftMarker.length)), name)
    }
    return {prefix, encode, decode}
  }

  function guestDrafts() {
    const names = []
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i)
      if (/^finora\.draft\.v1:(guest:personal|demo%3Aguest:demo):/.test(name)) names.push(name)
    }
    return names
  }

  async function copyGuestDrafts() {
    const originals = []
    for (const name of guestDrafts()) {
      const destination = drafts((name.includes(':demo:') ? 'demo:' : '') + account(deviceId))
      const target = destination.prefix + name.split(':').slice(2).join(':')
      const raw = localStorage.getItem(name)
      if (raw === null) continue
      const existing = localStorage.getItem(target)
      const sealed = existing ?? await destination.encode(target, raw)
      if (await destination.decode(target, sealed) !== raw || localStorage.getItem(target) !== existing)
        throw new Error(changed)
      if (!existing) localStorage.setItem(target, sealed)
      originals.push({name, raw})
    }
    return originals
  }

  // Removing old localStorage values cannot be part of an IndexedDB commit.
  // Persist an encrypted checklist in that commit so an interrupted cleanup
  // can resume on unlock without deleting a subsequently changed guest value.
  async function fingerprint(raw) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
    return Array.from(new Uint8Array(hash)).join('.')
  }

  async function finishCleanup(slot, box) {
    const purpose = 'cleanup:' + slot
    const entry = await transactionFor('readonly', value => value, purpose)
    if (!entry) return
    const originals = await box.open(entry, purpose)
    for (const {name, hash} of originals) {
      const raw = localStorage.getItem(name)
      if (raw !== null && await fingerprint(raw) === hash && localStorage.getItem(name) === raw)
        localStorage.removeItem(name)
    }
    await transactionFor('readwrite', (current, put, store) => {
      if (JSON.stringify(entry) === JSON.stringify(current)) store.delete(purpose)
    }, purpose)
  }

  async function migrateDrafts(slot) {
    const scopes = [drafts(slot), drafts('demo:' + slot)]
    // Enumerating a live Storage by index while updating it can skip a plain
    // draft if the browser changes key order between writes.
    const names = Array.from({length:localStorage.length}, (_,i) => localStorage.key(i))
    for (const name of names) {
      const scope = scopes.find(item => name?.startsWith(item.prefix))
      if (!scope) continue
      const raw = localStorage.getItem(name)
      if (raw === null || raw.startsWith(draftMarker)) continue
      const sealed = await scope.encode(name, raw)
      if (await scope.decode(name, sealed) !== raw || localStorage.getItem(name) !== raw)
        throw new Error(changed)
      localStorage.setItem(name, sealed)
    }
  }

  async function open(userId = null) {
    if (!canSync) return read()
    viewer = userId
    key = viewer ? account(viewer) : 'current'
    if (viewer) VaultPFM.box(viewer)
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
    const record = await read()
    if (viewer) {
      await finishCleanup(key, VaultPFM.box(viewer))
      await migrateDrafts(key)
    }
    return record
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

  async function transactionFor(mode, action, slot, includeGuest = false, migrating = false) {
    const database = await connect()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('profile', mode)
      const store = transaction.objectStore('profile')
      // A tab opened before local protection was enabled must not be able to
      // continue writing plaintext, or claim a pending device transfer.
      const checkDevice = viewer !== deviceId && (includeGuest || (slot === 'current' && !(migrating && viewer)))
      const headerRequest = checkDevice && store.get('device-header')
      const guestRequest = includeGuest && store.get('current')
      const request = store.get(slot)
      let result, failure
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure || transaction.error || new Error(t("Không thể lưu dữ liệu.")))
      request.onsuccess = () => {
        try {
          if (headerRequest?.result) throw new Error(changed)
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

  function hasVault(userId) {
    return transactionFor('readonly', row => !!row && Object.hasOwn(row, 'sealed'), account(userId))
  }

  // Before first encryption, a missing remote row must not be mistaken for
  // a new account. Otherwise an empty upload could turn into synced deletions.
  async function checkEnrollment(userId, revision) {
    function check(row) {
      if (!row) return
      if (Object.hasOwn(row, 'sealed') || row.meta?.cloudRevision > revision ||
          (row.meta?.base && !revision)) throw new Error(changed)
    }
    await transactionFor('readonly', check, account(userId))
    if (!await localHeader()) {
      await transactionFor('readonly', row => {
        if (row?.meta?.userId === userId) check(row)
      }, 'current', false, true)
    }
  }

  // Distinct AAD prevents older clients from interpreting an index as an
  // empty legacy profile and overwriting it.
  const indexPurpose = (row, slot) => row.annual === 2 ? 'annual:' + slot : slot

  // Immutable year packets shared by current data, sync baselines and history.
  // References live inside the authenticated index. Collect unused packets
  // in the same IndexedDB transaction that replaces that index.
  function annualStore(box, slot) {
    const prefix = 'year:' + slot + ':'
    const pending = new Map(), known = new Map(), opened = new Map()
    let history = {}, previous = new Set()
    function live(row) {
      const refs = [row.raw, row.meta?.base, row.meta?.backup?.local, row.meta?.backup?.cloud]
      return new Set([...refs.filter(Boolean).flatMap(Object.values), ...Object.values(history).flat()])
    }

    async function unpack(refs) {
      const parts = {}
      const requests = await transactionFor('readonly', (_, put, store) =>
        Object.entries(refs).map(([year,id]) => {
          if (!id.startsWith(prefix + year + ':')) throw new Error(changed)
          return [year,id,opened.has(id) ? null : store.get(id)]
        }),slot)
      for (const [year,id,request] of requests) {
        const part = opened.get(id) ?? await box.open(request.result, id)
        opened.set(id, part)
        known.set(year + ':' + JSON.stringify(part), id)
        parts[year] = part
      }
      return codec.joinYears(parts)
    }

    async function pack(data) {
      const refs = {}
      for (const [year,part] of Object.entries(codec.splitYears(data))) {
        const json = JSON.stringify(part)
        const token = year + ':' + json
        if (!known.has(token)) {
          const id = prefix + year + ':' + crypto.randomUUID()
          const packet = await box.seal(part, id)
          if (JSON.stringify(await box.open(packet, id)) !== json) throw new Error(changed)
          pending.set(id, packet)
          known.set(token, id)
        }
        refs[year] = known.get(token)
      }
      return refs
    }

    async function transform(row, convert) {
      if (row.meta?.base) row.meta.base = await convert(row.meta.base)
      for (const key of ['local','cloud']) {
        if (row.meta?.backup?.[key]) row.meta.backup[key] = await convert(row.meta.backup[key])
      }
    }

    return {
      async open(index) {
        if (index.annual !== 2) return index
        const row = index.row
        history = index.history
        previous = live(row)
        if (row.raw) row.raw = codec.toJSON(await unpack(row.raw))
        await transform(row, unpack)
        return row
      },
      async archive(raw, id) {
        const refs = await pack(codec.fromJSON(raw))
        history[id] = Object.values(refs)
        return {annual:2, refs}
      },
      async restore(item) {
        return item.annual === 2 ? codec.toJSON(await unpack(item.refs)) : item
      },
      async prepare(value, removed) {
        const row = structuredClone(value)
        if (row.raw) row.raw = await pack(codec.fromJSON(row.raw))
        await transform(row, pack)
        for (const id of removed) delete history[id]
        return {annual:2, row, history}
      },
      commit(store, index) {
        const keep = live(index.row)
        for (const id of previous) if (!keep.has(id)) store.delete(id)
        for (const [id, packet] of pending) if (keep.has(id)) store.add(packet, id)
      }
    }
  }

  // Verify a candidate before committing a recovery or password change. This
  // must never activate that key, migrate a legacy record, or switch profiles.
  async function verifyBox(box) {
    const slot = account(box.userId)
    const row = await transactionFor('readonly', value => value, slot)
    if (!row || !Object.hasOwn(row, 'sealed')) return 0
    const opened = await annualStore(box, slot).open(await box.open(row.sealed, indexPurpose(row,slot)))
    const revision = opened.meta?.cloudRevision ?? 0
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error(changed)
    return revision
  }

  function localHeader() {
    return transactionFor('readonly', row => row ?? null, 'device-header')
  }

  function saveHeader(envelope, previous = null) {
    return transactionFor('readwrite', (row, put) => {
      if (!envelope || JSON.stringify(row ?? null) !== JSON.stringify(previous)) throw new Error(changed)
      put(envelope)
    }, 'device-header')
  }

  // IndexedDB transactions close while Web Crypto is awaiting a result. Prepare
  // ciphertext outside the transaction, then compare the original records and
  // atomically commit all changed slots and immutable history entries.
  async function access(mode, action, slot = key, includeGuest = false, migrating = false, originals = []) {
    if (slot === 'current') return transactionFor(mode, action, slot, includeGuest, migrating)
    const box = VaultPFM.box(viewer)
    const before = await transactionFor('readonly', (row, put, store, guest) => ({row, guest}), slot, includeGuest)
    const legacy = before.row && !Object.hasOwn(before.row, 'sealed')
    if (legacy && (!Object.hasOwn(before.row, 'raw') || !Number.isSafeInteger(before.row.revision)))
      throw new Error(changed)
    const annual = annualStore(box, slot)
    const index = !legacy && before.row && await box.open(before.row.sealed, indexPurpose(before.row,slot))
    const row = legacy ? structuredClone(before.row) : index && await annual.open(index)
    const guest = before.guest && structuredClone(before.guest)
    const originalHistory = [...(legacy ? row.history ?? [] : []), ...(guest?.history ?? [])]
    const added = new Map(), removed = new Set()
    let replacement = legacy || (index && index.annual !== 2 && mode === 'readwrite') ? row : null, guestReplacement, requested
    const staged = {
      add(raw, id) { added.set(id, raw) },
      delete(id) { removed.add(id) },
      get(id) { requested = id },
      put(value, target) {
        if (!includeGuest || target !== 'current') throw new Error(changed)
        guestReplacement = value
      }
    }
    const result = action(row, value => { replacement = value }, staged, guest)
    const validId = id => typeof id === 'string' &&
      (id.startsWith('version:' + slot + ':') || id.startsWith('version:current:'))
    if (requested !== undefined) {
      if (!validId(requested) || legacy) throw new Error(changed)
      const item = await transactionFor('readonly', value => value, requested)
      return {result:await annual.restore(await box.open(item.sealed, requested))}
    }
    if (!replacement) return result
    for (const id of removed) if (!validId(id)) throw new Error(changed)
    const seal = async (value, purpose, verify = false) => {
      const sealed = await box.seal(value, purpose)
      if (verify && JSON.stringify(await box.open(sealed, purpose)) !== JSON.stringify(value))
        throw new Error(changed)
      return {sealed, vaultId:box.envelope.id}
    }
    const migrated = new Map()
    for (const {id} of originalHistory) {
      if (!validId(id)) throw new Error(changed)
      if (removed.has(id)) continue
      const raw = await transactionFor('readonly', value => value, id)
      if (typeof raw !== 'string') throw new Error(changed)
      migrated.set(id, await seal(raw, id, true))
    }
    for (const [id, raw] of added) added.set(id, await seal(await annual.archive(raw, id), id, true))
    const next = await annual.prepare(replacement, removed)
    const encrypted = {annual:2, ...await seal(next, 'annual:' + slot, true)}
    if (legacy && before.row.raw && localStorage.getItem(codec.key) === before.row.raw)
      originals.push({name:codec.key,raw:before.row.raw})
    const cleanup = []
    for (const {name,raw} of originals) cleanup.push({name,hash:await fingerprint(raw)})
    const checklist = cleanup.length && await box.seal(cleanup, 'cleanup:' + slot)
    await transactionFor('readwrite', (current, put, store, currentGuest) => {
      if (JSON.stringify(before.row) !== JSON.stringify(current) ||
          JSON.stringify(before.guest) !== JSON.stringify(currentGuest)) throw new Error(changed)
      annual.commit(store, next)
      put(encrypted)
      if (checklist) store.add(checklist, 'cleanup:' + slot)
      if (guestReplacement) store.put(guestReplacement, 'current')
      for (const id of removed) store.delete(id)
      for (const [id, payload] of migrated) store.put(payload, id)
      for (const [id, payload] of added) store.add(payload, id)
    }, slot, includeGuest)
    if (checklist) await finishCleanup(slot, box)
    return result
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

  async function write(data, expected, {meta, label = 'Trước khi đồng bộ', guestRevision, receipt, cloud, originals} = {}) {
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
        const device = viewer === deviceId
        if (device && !guest && guestRevision === 0) guest = empty()
        if (device && guest?.raw && decode(guest).data.demo && !guest.demoRaw) {
          guest.demoRaw = guest.raw
          guest.raw = null
        }
        if (!viewer || !guest || guest.revision !== guestRevision || guest.meta?.userId ||
            (!device && !guest.raw) || (guest.raw && decode(guest).data.demo)) throw new Error(changed)
        retain(guest, store)
        archive(row, store, guest.raw, 'Hồ sơ khách trước khi chuyển')
        row.history.push(...guest.history)
        if (device && !row.demoRaw && guest.demoRaw) {
          row.demoRaw = guest.demoRaw
          delete guest.demoRaw
        }
        store.put({...empty(), revision:guest.revision + 1, demoRaw:guest.demoRaw}, 'current')
      }
      const revision = row.revision + 1
      put({...row, raw, revision, meta:meta ?? row.meta})
      return revision
    }, key, guestRevision !== undefined, false, originals)
  }

  async function guest() {
    if (!viewer) return null
    if (viewer !== deviceId && await localHeader()) return null
    return access('readonly', row => {
      if (viewer === deviceId && !row?.raw && (row?.history?.length || row?.demoRaw || guestDrafts().length))
        return {revision:row?.revision ?? 0, data:{version:1, demo:false, snapshots:[], goals:{}}}
      if (!row?.raw || row.meta?.userId) return null
      const record = decode(row)
      if (viewer === deviceId && record.data.demo && !row.demoRaw)
        return {revision:row.revision, data:{version:1,demo:false,snapshots:[],goals:{}}}
      return record.data.demo ? null : record
    }, 'current')
  }

  async function moveGuest(data, expected, guestRevision) {
    // localStorage and IndexedDB have no common transaction. Verify the new
    // draft first, then remove originals only after the full profile commits.
    const originals = viewer === deviceId ? await copyGuestDrafts() : []
    const old = localStorage.getItem(codec.key)
    if (old) {
      const matches = await access('readonly', (row, put, store) => {
        if (row?.revision !== guestRevision) return []
        if (row.raw === old || (viewer === deviceId && row.demoRaw === old)) return [{result:old}]
        return (row.history ?? []).filter(item => item.time > Date.now() - lifetime &&
          item.id.startsWith('version:current:')).map(item => store.get(item.id))
      }, 'current')
      if (matches.some(request => request.result === old)) originals.push({name:codec.key, raw:old})
    }
    return write(data, expected, {label:'Trước khi chuyển dữ liệu khách', guestRevision, originals})
  }

  async function recover() {
    return canSync ? access('readonly', row => row?.raw ?? null) : localStorage.getItem(codec.key)
  }

  globalThis.LocalPFM = Object.freeze({
    canSync, open, read, recover, demo, history, restore, guest, drafts, hasVault, verifyBox, checkEnrollment,
    localHeader, saveHeader, deviceId, moveGuest,
    save: (data, expected, label = 'Trước khi chỉnh sửa', receipt) => write(data, expected, {label, receipt}),
    commit: (data, expected, meta, cloud) => write(data, expected, {meta, cloud}),
    meta: async () => canSync ? access('readonly', row => row?.meta ?? {}) : {}
  })
})()
