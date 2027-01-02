// v1 is a protocol. Never change its KDF, encoding or AAD in place.
(() => {
  'use strict'
  const encoder = new TextEncoder()
  const decoder = new TextDecoder('utf-8', {fatal:true})
  const aes = {name:'AES-GCM', length:256}
  const kdf = Object.freeze({m:65536, t:3, p:1, dkLen:32})
  const random = length => crypto.getRandomValues(new Uint8Array(length))
  const translate = (vi, en) => globalThis.FinoraLocale?.language === 'en' ? en : vi
  const invalid = () => new Error(translate('Dữ liệu mã hóa không hợp lệ.', 'Invalid encrypted data.'))
  const locked = () => new Error(translate('Hồ sơ đã khóa.', 'The profile is locked.'))
  const denied = () => new Error(translate('Sai thông tin mở khóa hoặc dữ liệu đã bị thay đổi.',
    'Incorrect credentials or modified data.'))
  let active = null, keys = new WeakMap()

  // Keep compatibility with browsers without Uint8Array.toBase64. Avoid spreading
  // a multi-megabyte profile as function arguments or silently truncating it.
  function encode(bytes) {
    if (bytes.toBase64) return bytes.toBase64()
    const chunks = []
    for (let i = 0; i < bytes.length; i += 8192)
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)))
    return btoa(chunks.join(''))
  }
  function decode(text, length) {
    if (typeof text !== 'string' || !text.length || text.length % 4 ||
        (length && text.length !== 4 * Math.ceil(length / 3))) throw invalid()
    let bytes
    try {
      if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(text)
      else {
        const binary = atob(text)
        bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      }
    } catch { throw invalid() }
    if ((length && bytes.length !== length) || encode(bytes) !== text) throw invalid()
    return bytes
  }
  function shape(value, fields) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== fields.length || !fields.every(k => Object.hasOwn(value,k))) throw invalid()
  }
  function validateWrap(wrap) {
    shape(wrap, ['iv','ct'])
    decode(wrap.iv,12)
    decode(wrap.ct,48)
    return Object.freeze({iv:wrap.iv, ct:wrap.ct})
  }
  function validate(envelope) {
    shape(envelope, ['v','id','salt','password','recovery'])
    const {v,id,salt,password,recovery} = envelope
    if (v !== 1) throw invalid()
    decode(id,16)
    decode(salt,16)
    return Object.freeze({v,id,salt,password:validateWrap(password),recovery:validateWrap(recovery)})
  }
  function checkUser(userId) {
    if (typeof userId !== 'string' || !userId) throw invalid()
    if (!globalThis.crypto?.subtle || !globalThis.FinoraArgon2id)
      throw new Error(translate('Cần HTTPS và trình duyệt hỗ trợ mã hóa.', 'Use HTTPS and a browser with encryption support.'))
  }
  function checkPassword(password) {
    if (typeof password !== 'string' || password.length > 2048 || [...password].length < 7 ||
        [...password].length > 1024 || !password.trim() || decoder.decode(encoder.encode(password)) !== password)
      throw new Error(translate('Mật khẩu cần từ 7 đến 1.024 ký tự.', 'Use 7 to 1,024 characters for your password.'))
  }
  function params(iv, ...context) {
    return {name:aes.name, iv, tagLength:128, additionalData:encoder.encode(JSON.stringify(['Finora',1,...context]))}
  }
  async function importWrapper(bytes) {
    try {
      return await crypto.subtle.importKey('raw', bytes, aes, false, ['wrapKey','unwrapKey'])
    } finally { bytes.fill(0) }
  }
  async function derive(password, salt) {
    checkPassword(password)
    const input = encoder.encode(password)
    try {
      return await importWrapper(await globalThis.FinoraArgon2id(input, decode(salt,16), kdf))
    } finally { input.fill(0) }
  }
  function readRecovery(code) {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw denied()
    return decode(code.replaceAll('-', '+').replaceAll('_', '/') + '=', 32)
  }
  // Keep the wrappable data key private to this module. Only wrapped copies
  // leave it, and neither the password nor the recovery code is persisted.
  async function protect(session, key, userId, id, password) {
    const salt = encode(random(16))
    async function wrap(wrapper, role) {
      const iv = random(12)
      const ct = await crypto.subtle.wrapKey('raw', key, wrapper, params(iv,'wrap',userId,id,salt,role))
      return {iv:encode(iv), ct:encode(new Uint8Array(ct))}
    }
    const pwd = await wrap(await derive(password,salt),'password')
    const bytes = random(32)
    const recovery = encode(bytes).replaceAll('+','-').replaceAll('/','_').slice(0,-1)
    const backup = await wrap(await importWrapper(bytes),'recovery')
    const envelope = validate({v:1,id,salt,password:pwd,recovery:backup})
    return {box:makeBox(session,key,userId,envelope), recovery}
  }
  async function create(userId, password) {
    checkUser(userId)
    checkPassword(password)
    const session = keys
    const key = await crypto.subtle.generateKey(aes,true,['encrypt','decrypt'])
    return protect(session,key,userId,encode(random(16)),password)
  }
  async function unlock(userId, input, secret, recover = false) {
    checkUser(userId)
    const session = keys
    const envelope = validate(input)
    const {id,salt} = envelope
    const role = recover ? 'recovery' : 'password'
    const {iv,ct} = envelope[role]
    const wrapper = recover ? await importWrapper(readRecovery(secret)) : await derive(secret,salt)
    let key
    try {
      key = await crypto.subtle.unwrapKey('raw',decode(ct,48),wrapper,
        params(decode(iv,12),'wrap',userId,id,salt,role),aes,true,['encrypt','decrypt'])
    } catch { throw denied() }
    return makeBox(session,key,userId,envelope)
  }
  function getKey(box) {
    const key = keys.get(box)
    if (!key) throw locked()
    return key
  }
  function makeBox(session, key, userId, envelope) {
    if (session !== keys) throw locked()
    const box = api(userId,envelope)
    keys.set(box,key)
    return box
  }
  function api(userId,envelope) {
    function profile(iv,purpose) {
      if (typeof purpose !== 'string' || !purpose) throw invalid()
      // The stable id lets password changes preserve offline data and history.
      return params(iv,'data',userId,envelope.id,purpose)
    }
    const box = Object.freeze({
      userId, envelope,
      rewrap: password => protect(keys,getKey(box),userId,envelope.id,password),
      async seal(value,purpose) {
        const iv = random(12)
        const json = JSON.stringify(value)
        if (json === undefined) throw invalid()
        const bytes = encoder.encode(json)
        try {
          const ct = await crypto.subtle.encrypt(profile(iv,purpose),getKey(box),bytes)
          getKey(box)
          return {iv:encode(iv),ct:encode(new Uint8Array(ct))}
        } finally { bytes.fill(0) }
      },
      async open(packet,purpose) {
        shape(packet,['iv','ct'])
        const algorithm = profile(decode(packet.iv,12),purpose)
        const key = getKey(box)
        let bytes
        try {
          bytes = new Uint8Array(await crypto.subtle.decrypt(algorithm,key,decode(packet.ct)))
          getKey(box)
          return JSON.parse(decoder.decode(bytes))
        } catch { throw invalid() }
        finally { bytes?.fill(0) }
      }
    })
    return box
  }
  globalThis.VaultPFM = Object.freeze({
    create, unlock, validate,
    async wrapForSession(box, secret) {
      const key = getKey(box)
      const wrapper = await importWrapper(decode(secret,32))
      const iv = random(12)
      const ct = await crypto.subtle.wrapKey('raw',key,wrapper,
        params(iv,'tab-session',box.userId,box.envelope))
      getKey(box)
      return {iv:encode(iv),ct:encode(new Uint8Array(ct))}
    },
    async resumeSession(userId, input, secret, packet) {
      checkUser(userId)
      const session = keys
      const envelope = validate(input)
      const {iv,ct} = validateWrap(packet)
      const wrapper = await importWrapper(decode(secret,32))
      const key = await crypto.subtle.unwrapKey('raw',decode(ct,48),wrapper,
        params(decode(iv,12),'tab-session',userId,envelope),aes,true,['encrypt','decrypt'])
      return makeBox(session,key,userId,envelope)
    },
    activate(box) {
      getKey(box)
      active = box
    },
    box(userId) {
      if (!active || active.userId !== userId) throw locked()
      return active
    },
    lock() {
      active = null
      keys = new WeakMap()
    }
  })
})()
