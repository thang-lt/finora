// Server-authoritative profiles. Never publish a change until the server
// acknowledges it. Only the temporary guest secret survives an OAuth redirect.
(() => {
  'use strict'
  const tr = (vi,en) => FinoraLocale.language === 'en' ? en : vi
  const changed = () => new Error(tr('Dữ liệu đã thay đổi. Hãy tải lại trang trước khi lưu.',
    'The data changed. Reload the page before saving.'))
  const invalid = () => new Error(tr('Không thể xác minh dữ liệu khách.', 'Cannot verify guest data.'))
  const guestSlot = 'finora.guest.key.v1'
  const encoder = new TextEncoder()
  const decoder = new TextDecoder('utf-8', {fatal:true})
  const codec = StoragePFM
  const empty = () => ({data:null,revision:0})
  const labels = new Map(), draftMap = new Map()
  let viewer, remote, sample, current, saving, candidate

  function base64(bytes) {
    let text = ''
    for (let i=0; i<bytes.length; i+=8192)
      text += String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(text)
  }
  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0))
  function guestSecret(create = false) {
    const stored = sessionStorage.getItem(guestSlot)
    if (stored) {
      const secret = JSON.parse(stored)
      if (!secret?.id || !secret.key || bytes(secret.key).length !== 32) throw invalid()
      return secret
    }
    if (!create) return null
    const secret = {id:crypto.randomUUID(),key:base64(crypto.getRandomValues(new Uint8Array(32)))}
    sessionStorage.setItem(guestSlot,JSON.stringify(secret))
    return secret
  }
  const guestKey = secret => crypto.subtle.importKey('raw',bytes(secret.key),'AES-GCM',false,['encrypt','decrypt'])
  const params = (secret,revision,iv) => ({
    name:'AES-GCM',iv,additionalData:encoder.encode(JSON.stringify(['Finora','guest',1,secret.id,revision]))
  })

  async function decodeGuest(secret, row) {
    if (!Number.isSafeInteger(row?.revision) || row.revision < 1 || !row.body) throw invalid()
    const iv = bytes(row.body.iv)
    if (iv.length !== 12) throw invalid()
    const raw = new Uint8Array(await crypto.subtle.decrypt(params(secret,row.revision,iv),
      await guestKey(secret),bytes(row.body.ct)))
    try {
      const data = codec.fromJSON(decoder.decode(raw))
      if (data.demo) throw invalid()
      return {revision:row.revision,data,expiresAt:row.expiresAt}
    } finally { raw.fill(0) }
  }

  async function guest() {
    const secret = guestSecret()
    if (!secret) return null
    const row = await CloudPFM.guest(secret.id)
    if (!row) {
      if (guestSecret()?.id === secret.id) sessionStorage.removeItem(guestSlot)
      return null
    }
    const record = await decodeGuest(secret,row)
    candidate = {id:secret.id,revision:record.revision}
    return record
  }

  async function saveGuest(data, expectedRevision) {
    const secret = guestSecret(!expectedRevision)
    if (!secret || (expectedRevision && candidate?.id !== secret.id)) throw changed()
    const raw = encoder.encode(codec.toJSON(data))
    if (raw.length > 1024*1024)
      throw new Error(tr('Dữ liệu khách vượt 1 MiB. Hãy đăng nhập trước khi lưu.',
        'Guest data exceeds 1 MiB. Sign in before saving.'))
    const revision = expectedRevision + 1
    const iv = crypto.getRandomValues(new Uint8Array(12))
    let body
    try {
      const encrypted = await crypto.subtle.encrypt(params(secret,revision,iv),await guestKey(secret),raw)
      body = {iv:base64(iv),ct:base64(new Uint8Array(encrypted))}
    } finally { raw.fill(0) }
    await decodeGuest(secret,{body,revision})
    let result
    try {
      result = await CloudPFM.guest(secret.id,{body,expectedRevision})
    } catch (error) {
      // A lost acknowledgement may already have committed. Only accept a
      // server copy with the exact expected revision and authenticated data.
      const row = await CloudPFM.guest(secret.id).catch(() => null)
      if (row?.revision !== revision ||
          codec.toJSON((await decodeGuest(secret,row)).data) !== codec.toJSON(data)) throw error
      result = row
    }
    if (result?.revision !== revision) throw changed()
    candidate = {id:secret.id,revision}
    return {revision,data,expiresAt:result.expiresAt}
  }

  function clear() {
    viewer = remote = sample = current = candidate = null
    labels.clear()
    draftMap.clear()
  }

  async function open(id = null) {
    if (saving) throw changed()
    clear()
    viewer = id
    if (id) {
      remote = CloudPFM.forUser(id)
      const row = await remote.read()
      if (row.legacy) row.revision = await remote.write(row.data,row.revision)
      current = {data:row.data,revision:row.revision}
    } else current = await guest() || empty()
    return read()
  }

  function read() {
    if (!current) throw changed()
    if (viewer) VaultPFM.box(viewer)
    return structuredClone(current)
  }

  async function save(data,expected,label,receipt,claim) {
    if (saving || !current || current.revision !== expected || data.demo) throw changed()
    const clean = codec.validate(data)
    const before = current
    saving = true
    try {
      const next = remote ? {data:clean,revision:await remote.write(clean,expected,claim)} :
        await saveGuest(clean,expected)
      if (before !== current) throw changed()
      current = next
      if (remote && expected) {
        const id = String(expected)
        if (label) labels.set(id,label)
        if (receipt) receipt.id = id
      }
      if (claim) {
        candidate = null
        if (guestSecret()?.id === claim.id) sessionStorage.removeItem(guestSlot)
      }
      return current.revision
    } finally { saving = false }
  }

  async function moveGuest(data,expected,guestRevision) {
    if (!remote || !candidate || candidate.revision !== guestRevision || guestSecret()?.id !== candidate.id)
      throw changed()
    return save(data,expected,undefined,undefined,candidate)
  }

  async function history() {
    if (!remote) return []
    VaultPFM.box(viewer)
    return (await remote.history()).map(({revision,time}) => {
      const id = String(revision)
      return {id,time,label:labels.get(id) || tr('Phiên bản ','Version ') + id}
    })
  }

  function drafts(scope) {
    const prefix = scope + ':'
    return {
      prefix,encode:(_,raw) => raw,decode:(_,raw) => raw,
      getItem:key => draftMap.get(key) ?? null,
      setItem:(key,value) => draftMap.set(key,value),
      removeItem:key => draftMap.delete(key)
    }
  }

  function demo(next) {
    if (next && !next.demo) throw changed()
    if (next) sample = codec.validate(next)
    return structuredClone(sample ??= PFM.sample())
  }

  globalThis.LocalPFM = Object.freeze({
    canSync:true,open,clear,read,save,guest,moveGuest,history,demo,drafts,
    busy:() => !!saving,
    restore:id => remote.restore(Number(id)),
    recover:() => current?.data ? codec.toJSON(read().data) : null,
    meta:() => ({userId:viewer,cloudRevision:current?.revision,expiresAt:current?.expiresAt})
  })
})()
