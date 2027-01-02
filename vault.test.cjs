const test = require('node:test')
const assert = require('node:assert/strict')
const {argon2Sync} = require('node:crypto')
require('./argon2id.js')
require('./vault.js')
const vault = globalThis.VaultPFM
const user = 'user:1'
const password = 'Mật khẩu riêng của tôi 🔑'
const profile = {bank:'Tiết kiệm',amount:12345678}
const flip = str => (str[0] === 'A' ? 'B' : 'A') + str.slice(1)
let original, envelope, recovery, packet

test.before(async () => {
  const result = await vault.create(user,password)
  original = result.box
  envelope = original.envelope
  recovery = result.recovery
  packet = await original.seal(profile,'account')
})

test('vendored KDF is interoperable with native Argon2id', {skip:!argon2Sync}, async () => {
  const salt = Buffer.from(envelope.salt,'base64')
  const native = argon2Sync('argon2id',{
    message:Buffer.from(password), nonce:salt, parallelism:1, memory:65536, passes:3, tagLength:32
  })
  const wrapper = await crypto.subtle.importKey('raw', native, 'AES-GCM', false, ['decrypt'])
  const {iv,ct} = envelope.password
  const additionalData = Buffer.from(JSON.stringify(['Finora',1,'wrap',user,envelope.id,envelope.salt,'password']))
  const raw = await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(iv,'base64'),additionalData},
    wrapper,Buffer.from(ct,'base64'))
  assert.equal(raw.byteLength,32)
})

test('independent salt, IV, id and random recovery material, no raw secrets in serialization', async () => {
  assert.match(recovery,/^[A-Za-z0-9_-]{43}$/)
  assert.equal(envelope.id.length,24)
  assert.equal(envelope.salt.length,24)
  assert.notEqual(envelope.salt,envelope.id)
  assert.equal(envelope.password.iv.length,16)
  assert.equal(envelope.password.ct.length,64)
  assert.notEqual(envelope.password.iv,envelope.recovery.iv)
  assert.ok(Object.isFrozen(envelope.password))
  assert.deepEqual(Object.keys(original).sort(),['envelope','open','rewrap','seal','userId'])
  const exported = JSON.stringify({original,packet})
  for (const secret of [password, recovery, profile.bank, String(profile.amount)]) assert.ok(!exported.includes(secret))
  const second = await original.seal(profile,'account')
  assert.notEqual(packet.iv,second.iv)
  assert.notEqual(packet.ct,second.ct)
  const unlocked = await vault.unlock(user,JSON.parse(JSON.stringify(envelope)),password)
  assert.deepEqual(await unlocked.open(second,'account'),profile)
})

test('invalid credential inputs are refused', async () => {
  for (const short of ['short','123456',' '.repeat(7),'x'.repeat(1025),'🙂'.repeat(6),null])
    await assert.rejects(vault.create(user,short))
  await assert.rejects(vault.unlock(user,envelope,'wrong password'))
  await assert.rejects(vault.unlock(user,envelope,flip(recovery),true))
  await assert.rejects(vault.unlock(user,envelope,recovery.slice(1),true))
  await assert.rejects(vault.unlock('another-user',envelope,recovery,true))
})

test('a wrapped tab key resumes only with its account, vault envelope and login key', async () => {
  const loginKey = Buffer.alloc(32,1).toString('base64')
  const otherLogin = Buffer.alloc(32,2).toString('base64')
  const box = await vault.unlock(user,envelope,recovery,true)
  const wrapped = await vault.wrapForSession(box,loginKey)
  const resumed = await vault.resumeSession(user,envelope,loginKey,wrapped)
  assert.deepEqual(await resumed.open(packet,'account'),profile)
  await assert.rejects(vault.resumeSession(user,envelope,otherLogin,wrapped))
  await assert.rejects(vault.resumeSession('other',envelope,loginKey,wrapped))
  const changed = {...envelope,password:{...envelope.password,ct:flip(envelope.password.ct)}}
  await assert.rejects(vault.resumeSession(user,changed,loginKey,wrapped))
})

test('cannot substitute the account, vault id, salt, packet or purpose', async () => {
  for (const field of ['id','salt']) {
    await assert.rejects(vault.unlock(user,{...envelope,[field]:flip(envelope[field])},recovery,true))
  }
  for (const field of ['iv','ct']) {
    const wrap = {...envelope.recovery,[field]:flip(envelope.recovery[field])}
    await assert.rejects(vault.unlock(user,{...envelope,recovery:wrap},recovery,true))
    await assert.rejects(original.open({...packet,[field]:flip(packet[field])},'account'))
  }
  await assert.rejects(original.open(packet,'account:2'))
  await assert.rejects(original.open(packet,''))
  await assert.rejects(original.open({...packet,extra:'data'},'account'))
  await assert.rejects(original.seal(undefined,'account'))
})

test('envelope accepts only supported, canonical fields', () => {
  for (const patch of [
    {v:2}, {dkLen:999}, {id:'AAAA'}, {salt:envelope.salt + '\n'},
    {password:{...envelope.password,iv:'x'.repeat(15)}},
    {recovery:{...envelope.recovery,ct:'?'.repeat(64)}},
    {recovery:{...envelope.recovery,snapshots:[]}}, {recovery:null}
  ]) assert.throws(() => vault.validate({...envelope,...patch}))
  assert.deepEqual(vault.validate({...envelope}),envelope)
})

test('recovery and rewrap preserve data but reject old credentials against current envelope', async () => {
  const recovered = await vault.unlock(user,envelope,recovery,true)
  assert.deepEqual(await recovered.open(packet,'account'),profile)
  const next = await recovered.rewrap('new test password')
  const current = next.box.envelope
  assert.equal(current.id,envelope.id)
  assert.notEqual(current.salt,envelope.salt)
  assert.notEqual(next.recovery,recovery)
  await assert.rejects(vault.unlock(user,current,recovery,true))
  await assert.rejects(vault.unlock(user,current,password))
  const fresh = await vault.unlock(user,current,'new test password')
  const restored = await vault.unlock(user,current,next.recovery,true)
  for (const box of [fresh,restored]) assert.deepEqual(await box.open(packet,'account'),profile)
})

test('large unicode profiles work with browser base64 fallback', async () => {
  const {fromBase64} = Uint8Array
  const {toBase64} = Uint8Array.prototype
  try {
    Uint8Array.fromBase64 = Uint8Array.prototype.toBase64 = undefined
    const value = 'đồng 💵'.repeat(150000)
    const data = await original.seal(value,'draft')
    assert.equal(await original.open(data,'draft'),value)
  } finally {
    Uint8Array.fromBase64 = fromBase64
    Uint8Array.prototype.toBase64 = toBase64
  }
})

test('locking invalidates cached boxes, in-flight operations and pending unlocks', async () => {
  assert.throws(() => vault.box(user))
  assert.throws(() => vault.activate({userId:user}))
  vault.activate(original)
  assert.equal(vault.box(user),original)
  assert.throws(() => vault.box('user:2'))
  const pending = [original.open(packet,'account'),vault.unlock(user,envelope,recovery,true)]
  vault.lock()
  await Promise.all(pending.map(p => assert.rejects(p)))
  assert.throws(() => vault.box(user))
  assert.throws(() => vault.activate(original))
  await assert.rejects(original.open(packet,'account'))
  await assert.rejects(original.seal(profile,'account'))
  const fresh = await vault.unlock(user,envelope,recovery,true)
  assert.deepEqual(await fresh.open(packet,'account'),profile)
})

test('seven-character passwords support creation, unlock and password changes', async () => {
  const first = await vault.create(user,'1234567');
  const opened = await vault.unlock(user,first.box.envelope,'1234567');
  const packet = await opened.seal(profile,'minimum-password');
  const next = await opened.rewrap('abcdefg');
  const changed = await vault.unlock(user,next.box.envelope,'abcdefg');
  assert.deepEqual(await changed.open(packet,'minimum-password'),profile);
  await assert.rejects(changed.rewrap('123456'));
  const unicode = await vault.create(user,'🙂'.repeat(7));
  assert.ok(await vault.unlock(user,unicode.box.envelope,'🙂'.repeat(7)));
});
