import test from 'node:test'
import assert from 'node:assert/strict'
import { requestTo } from './e2e/http.mjs'
import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { testUtils } from 'better-auth/plugins'
import { createAuth } from './auth.mjs'
import { createServer } from './server.mjs'

const origin = 'http://127.0.0.1:4173'
const base64 = (size, n) => Buffer.alloc(size, n).toString('base64')
const sealed = n => ({iv:base64(12,n), ct:base64(48,n)})
const vault = {v:1, id:base64(16,1), salt:base64(16,2), password:sealed(3), recovery:sealed(4)}
const profile = n => ({vault,body:sealed(n)})

test('local-only use needs no OAuth secrets and partial setup fails closed', async () => {
  assert.equal(await createAuth(null, {}), null)
  const secret = randomBytes(32).toString('hex')
  assert.equal(await createAuth(null, {BETTER_AUTH_SECRET:secret}), null)
  await assert.rejects(createAuth(null, {NODE_ENV:'production'}), /GOOGLE_CLIENT_ID/)
  await assert.rejects(createAuth(null, {
    NODE_ENV:'production', BETTER_AUTH_SECRET:secret, GOOGLE_CLIENT_ID:'test',
    GOOGLE_CLIENT_SECRET:'test', BETTER_AUTH_URL:origin
  }), /HTTPS/)
  await assert.rejects(createAuth(null, {GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com'}))
})

test('Finora HTTP API with SQLite and Better Auth', async t => {
  const alternateOrigin = 'https://finora.example.com'
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const auth = await createAuth(db, {
    BETTER_AUTH_URL:origin,
    BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET:'test-secret'
  })
  const server = createServer({db, auth, origin, trustedOrigins:[origin, alternateOrigin]})
  const request = requestTo(server, origin)
  const get = (path, headers) => request(path, {headers})
  const post = (path, headers, body) => request(path, {
    method:'POST', headers:{origin, 'content-type':'application/json', ...headers},
    body:JSON.stringify(body)
  })

  // Seed the same SQLite database via a separate, test-only Better Auth instance.
  const fixtures = betterAuth({...auth.options, plugins:[testUtils()]})
  const {test:helpers} = await fixtures.$context
  async function account(email) {
    const user = await helpers.saveUser(helpers.createUser({email}))
    const {headers} = await helpers.login({userId:user.id})
    return {cookie:headers.get('cookie'), 'x-finora-user':user.id}
  }
  const alice = await account('alice@example.com')
  const bob = await account('bob@example.com')
  const read = async headers => (await get('/api/profile', headers)).json()
  const save = (headers, data, expectedRevision) => post('/api/profile', headers, {data, expectedRevision})

  await t.test('only public assets and public configuration are served', async () => {
    for (const [path, asset] of [
      ['/app','/index.html'], ['/app?connect=google','/index.html']
    ]) {
      const response = await get(path)
      assert.equal(response.status, 200, path)
      const policy = response.headers.get('content-security-policy')
      assert.match(policy, /script-src 'self'$/)
      assert.match(policy, /frame-ancestors 'none'/)
      assert.match(policy, /base-uri 'none'/)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(await response.text(), await (await get(asset)).text(), path)
    }
    for (const file of ['landing.css','landing.js','growth.png','locale.js',
      'vault.js','vault-ui.js','vault.css','argon2id.js']) {
      const response = await get('/' + file)
      assert.equal(response.status, 200)
      if (file === 'growth.png') assert.match(response.headers.get('content-type'), /^image\/png/)
      if (file.endsWith('.js')) assert.match(response.headers.get('content-type'), /^text\/javascript/)
      await response.arrayBuffer()
    }
    assert.deepEqual(await (await get('/api/config')).json(), {configured:true})
    for (const path of ['/.env', '/auth.mjs', '/server.mjs', '/profiles.mjs', '/package.json',
      '/data/finora.sqlite', '/data/finora.sqlite-wal', '/data/finora.sqlite-shm']) {
      assert.equal((await get(path)).status, 404, path)
    }
  })

  await t.test('the packaged app allows its built-in scripts without arbitrary inline script execution', async () => {
    const response = await get('/Finora.html')
    const policy = response.headers.get('content-security-policy').split('script-src ')[1]
    const html = (await response.text()).replace(/\r\n?/g, '\n')
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    assert.ok(scripts.length > 0)
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/)
    for (const [,script] of scripts)
      assert.ok(policy.includes("'sha256-" + createHash('sha256').update(script).digest('base64') + "'"))
  })

  await t.test('public search pages, language variants and indexing rules', async () => {
    const home = 'https://taichinhrorang.ai.studio/'
    for (const [path,lang,heading,label] of [
      ['/','vi','Rõ tài chính, vững tương lai','Theo dõi tài sản ròng theo tháng'],
      ['/en/','en','Know your worth. Own your future.','Track your net worth each month']
    ]) {
      const response = await get(path)
      assert.equal(response.status,200)
      assert.equal(response.headers.get('x-robots-tag'),null)
      const html = await response.text()
      assert.ok(html.includes('<html lang="' + lang + '">'))
      assert.ok(html.includes('rel="canonical" href="' + home + path.slice(1) + '"'))
      assert.ok(html.includes('hreflang="en" href="' + home + 'en/"'))
      assert.ok(html.includes('hreflang="vi" href="' + home + '"'))
      assert.equal(html.match(/<h1>(.*?)<\/h1>/)[1].replace(/<[^>]+>/g,''),heading)
      assert.equal(html.match(/<div class="eyebrow"[^>]*>([^<]+)/)[1],label)
      assert.ok(html.includes('href="/app"'))
      assert.equal(JSON.parse(html.split('application/ld+json">')[1].split('</script>')[0])['@type'],'WebApplication')
    }
    assert.equal((await get('/?lang=en&utm_source=test')).headers.get('location'),'/en/?utm_source=test')
    const redirect = await get('/landing.html?utm_source=test')
    assert.equal(redirect.status,301)
    assert.equal(redirect.headers.get('location'),'/?utm_source=test')
    for (const path of ['/app','/index.html','/Finora.html']) {
      assert.equal((await get(path)).headers.get('x-robots-tag'),'noindex')
    }
    assert.ok((await (await get('/robots.txt')).text()).includes(home + 'sitemap.xml'))
    const xml = await (await get('/sitemap.xml')).text()
    assert.deepEqual([...xml.matchAll(/<loc>([^<]+)/g)].map(m=>m[1]),[home,home + 'en/'])
    assert.equal((await get('/growth.webp')).headers.get('content-type'),'image/webp')
  })

  await t.test('anonymous clients cannot read or write a profile', async () => {
    assert.equal(await (await get('/api/session')).json(), null)
    assert.equal((await get('/api/profile')).status, 401)
    assert.equal((await save({}, profile(10), 0)).status, 401)
  })

  await t.test('Google sign-in starts with the configured callback, without contacting Google', async () => {
    const response = await post('/api/auth/sign-in/social', {}, {
      provider:'google', callbackURL:origin + '/app?connect=google', disableRedirect:true
    })
    assert.equal(response.status, 200)
    const url = new URL((await response.json()).url)
    assert.equal(url.hostname, 'accounts.google.com')
    assert.equal(url.searchParams.get('redirect_uri'), origin + '/api/auth/callback/google')
    assert.ok(url.searchParams.get('state'))
  })

  await t.test('session identity, request origin and account binding protect both directions', async () => {
    const session = await (await get('/api/session', alice)).json()
    assert.equal(session.userId,alice['x-finora-user'])
    assert.equal(session.email,'alice@example.com')
    assert.match(session.unlockKey,/^[A-Za-z0-9+/]{43}=$/)
    assert.equal((await (await get('/api/session', alice)).json()).unlockKey,session.unlockKey)
    assert.notEqual((await (await get('/api/session', bob)).json()).unlockKey,session.unlockKey)
    const switched = {...bob, 'x-finora-user':alice['x-finora-user']}
    assert.equal((await get('/api/profile', switched)).status, 403)
    assert.equal((await save(switched, profile(50), 0)).status, 403)
    assert.equal((await save({...alice, origin:'https://example.org'}, profile(40), 0)).status, 403)
    assert.deepEqual(await read(alice), {data:null, revision:0})
    assert.deepEqual(await read(bob), {data:null, revision:0})
  })

  await t.test('only one write from the same revision succeeds and the other account is isolated', async () => {
    const writes = await Promise.all([100, 200].map(amount => save(alice, profile(amount), 0)))
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 409])
    const winning = writes[0].ok ? 100 : 200
    assert.deepEqual(await read(alice), {data:profile(winning), revision:1})
    assert.deepEqual(await (await save({...alice, origin:alternateOrigin}, profile(300), 1)).json(), {revision:2})
    assert.equal((await save(alice, profile(400), 1)).status, 409)
    assert.equal((await save(alice, {...profile(500), demo:true}, 2)).status, 400)
    assert.deepEqual(await read(alice), {data:profile(300), revision:2})
    assert.deepEqual(await read(bob), {data:null, revision:0})
  })

  await t.test('plaintext clients, invalid requests and a competing vault cannot clobber account data', async () => {
    const legacy = {version:1, demo:false, goals:{2026:999}, snapshots:[]}
    assert.equal((await save(bob, legacy, 0)).status, 400)
    assert.equal((await save(alice, legacy, 2)).status, 400)
    assert.equal((await save(alice, {...profile(1), vault:{...vault,id:base64(16,66)}}, 2)).status, 409)
    const body = {data:profile(1), expectedRevision:2}
    assert.equal((await post('/api/profile', alice, {...body, legacy})).status, 400)
    assert.equal((await save({...alice,'content-type':'text/plain'},body.data,2)).status, 415)
    assert.equal((await save({...alice,origin:''},body.data,2)).status, 403)
    assert.equal((await save({...alice,'content-length':22 * 1024 * 1024},body.data,2)).status, 413)
    for (const raw of ['{', Buffer.from([0xff]), JSON.stringify(body).replace('"expectedRevision":2','"expectedRevision":2.0')]) {
      const invalid = await request('/api/profile', {
        method:'POST', headers:{origin,'content-type':'application/json',...alice}, body:raw
      })
      assert.equal(invalid.status, 400)
      assert.deepEqual(await invalid.json(), {error:400})
    }
    const response = await get('/api/profile', alice)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), {data:profile(300), revision:2})
    assert.deepEqual(await read(bob), {data:null, revision:0})
  })

  await t.test('sign-out revokes access even with the previous cookie', async () => {
    assert.equal((await post('/api/auth/sign-out', alice, {})).status, 200)
    assert.equal((await get('/api/profile', alice)).status, 401)
  })

  await t.test('the browser protocol migrates, recovers and rewraps against the real SQLite API', async t => {
    await import('./argon2id.js')
    await import('./vault.js')
    await import('./cloud.js')
    const {CloudPFM, VaultPFM} = globalThis
    t.after(() => VaultPFM.lock())
    const owner = await account('migrate@example.com')
    const id = owner['x-finora-user']
    const original = {version:1, demo:false, goals:{}, snapshots:[
      {month:'2026-01', items:[{id:'bank1', name:'Private deposit', category:'bank', value:321}]}
    ]}
    db.prepare('INSERT INTO finora_profiles VALUES (?,?,?)').run(id, 9, JSON.stringify(original))
    const password = 'a test password only'
    const nextPassword = 'a replacement password'
    const payloads = []
    t.mock.method(globalThis, 'fetch', (path, {method, headers, body}) => {
      assert.equal(path, '/api/profile')
      if (body) payloads.push(body)
      return request(path, {method, headers:{...headers, origin, cookie:owner.cookie}, body})
    })
    const remote = CloudPFM.forUser(id)
    const old = await remote.inspect()
    assert.deepEqual(old, {data:original, revision:9})
    const first = await VaultPFM.create(id, password)
    assert.equal(await remote.upload(old.data, old.revision, first.box), 10)
    const saved = await remote.inspect()
    assert.deepEqual(saved.data, JSON.parse(payloads[0]).data)
    await assert.rejects(remote.decrypt({...saved, revision:11}, first.box))
    VaultPFM.lock()
    const recovered = await VaultPFM.unlock(id, saved.data.vault, first.recovery, true)
    const next = await recovered.rewrap(nextPassword)
    assert.equal(await remote.upload(await remote.decrypt(saved, recovered), saved.revision, next.box), 11)
    const updated = await remote.inspect()
    await assert.rejects(remote.decrypt(updated, recovered))
    VaultPFM.lock()
    VaultPFM.activate(await VaultPFM.unlock(id, updated.data.vault, nextPassword))
    assert.deepEqual(await remote.read(), {data:original, revision:11})
    assert.equal(payloads.length, 2)
    const stored = db.prepare('SELECT data FROM finora_profiles WHERE user_id=?').get(id).data
    for (const raw of [...payloads,stored])
      for (const secret of ['Private deposit','snapshots',password,nextPassword,first.recovery,next.recovery])
        assert.equal(raw.includes(secret), false)
  })
})

