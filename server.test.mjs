import test from 'node:test'
import assert from 'node:assert/strict'
import { requestTo } from './e2e/http.mjs'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { testUtils } from 'better-auth/plugins'
import { createAuth } from './auth.mjs'
import { createServer } from './server.mjs'

const origin = 'http://127.0.0.1:4173'
const profile = amount => ({version:1, demo:false, goals:{2026:amount}, snapshots:[]})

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
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const auth = await createAuth(db, {
    BETTER_AUTH_URL:origin,
    BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET:'test-secret'
  })
  const server = createServer({db, auth, origin})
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
      assert.equal(await response.text(), await (await get(asset)).text(), path)
    }
    for (const file of ['landing.css','landing.js','growth.png','locale.js']) {
      const response = await get('/' + file)
      assert.equal(response.status, 200)
      if (file === 'growth.png') assert.match(response.headers.get('content-type'), /^image\/png/)
      await response.arrayBuffer()
    }
    assert.deepEqual(await (await get('/api/config')).json(), {configured:true})
    for (const path of ['/.env', '/auth.mjs', '/server.mjs', '/package.json', '/data/finora.sqlite']) {
      assert.equal((await get(path)).status, 404, path)
    }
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
    assert.deepEqual(await (await get('/api/session', alice)).json(), {
      userId:alice['x-finora-user'], email:'alice@example.com'
    })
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
    assert.deepEqual(await (await save(alice, profile(300), 1)).json(), {revision:2})
    assert.equal((await save(alice, profile(400), 1)).status, 409)
    assert.equal((await save(alice, {...profile(500), demo:true}, 2)).status, 400)
    assert.deepEqual(await read(alice), {data:profile(300), revision:2})
    assert.deepEqual(await read(bob), {data:null, revision:0})
  })

  await t.test('sign-out revokes access even with the previous cookie', async () => {
    assert.equal((await post('/api/auth/sign-out', alice, {})).status, 200)
    assert.equal((await get('/api/profile', alice)).status, 401)
  })
})

