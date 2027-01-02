import http from 'node:http'
import {createHash, createHmac} from 'node:crypto'
import {mkdir, readFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fromNodeHeaders, toNodeHandler} from 'better-auth/node'
import {createAuth} from './auth.mjs'
import {maxRequestBytes} from './profiles.mjs'
import {createOnlineStore,guestCookie} from './online-db.mjs'
import {ensureIdentity,guardDatabase,startBackups} from './safety.mjs'

import {servePublicPage} from './public-pages.cjs'

const assets = new Set([
  'landing.css','landing.js','growth.png',
  'index.html','Finora.html','style.css','responsive.css','editor.css','design.css','holdings.css',
  'locale.js','model.js','numeric-input.js','holdings.js','storage.js','shared.js','charts.js','overview.js',
  'editor.js','views.js','online.js','legacy.js','cloud.js','sync-ui.js','import-ui.js','app.js',
  'argon2id.js','vault.js','vault-ui.js','vault.css'
])
const types = {html:'text/html',css:'text/css',js:'text/javascript',png:'image/png'}

function appPolicy(packaged) {
  // The offline distribution inlines the same scripts as /app. Allow those
  // specific blocks when served over HTTP, without allowing inline handlers.
  const scripts = ["'self'"]
  if (packaged) {
    const html = packaged.toString('utf8').replace(/\r\n?/g, '\n')
    for (const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))
      scripts.push("'sha256-" + createHash('sha256').update(code).digest('base64') + "'")
  }
  return "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; " +
    "form-action 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src " + scripts.join(' ')
}

async function parseBody(req,max = maxRequestBytes) {
  const tooLarge = () => Object.assign(new Error('Payload too large'), {status:413})
  if (Number(req.headers['content-length']) > max) throw tooLarge()
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length
    if (size > max) throw tooLarge()
    chunks.push(chunk)
  }
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
    return JSON.parse(text, (key,value,context) => {
      if (typeof value === 'number' && !/^\d+$/.test(context.source)) throw new Error()
      return value
    })
  } catch {
    throw Object.assign(new Error('Invalid body'), {status:400})
  }
}

export function createServer({db,auth,origin,trustedOrigins=[origin]}) {
  const allowedOrigins = new Set(trustedOrigins.filter(Boolean))
  const store = db && createOnlineStore(db,!!auth,ensureIdentity(db).generation)
  const secure = origin.startsWith('https://')
  // A proxy must additionally rate-limit by the true client IP. Never trust
  // a forwarded IP header supplied by an untrusted direct client.
  const limits = new Map()
  function writeBudget(req) {
    const ip = req.socket.remoteAddress
    const now = Date.now()
    const bucket = limits.get(ip)
    if (!bucket || bucket.until<=now) limits.set(ip,{until:now+60000,writes:0,creates:0})
    const current = limits.get(ip)
    return current
  }
  const handleAuth = auth && toNodeHandler(auth)
  const server = http.createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Content-Security-Policy',appPolicy())
    const reply = (status,body={error:status}) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(body))
    }
    try {
      if (await servePublicPage(req,res)) return
      const path = req.url.split('?')[0]
      const file = path === '/app' ? 'index.html' : path.slice(1)
      if (assets.has(file)) {
        if (!['GET','HEAD'].includes(req.method)) return reply(405)
        const bytes = await readFile(new URL(file,import.meta.url))
        if (file === 'Finora.html') res.setHeader('Content-Security-Policy',appPolicy(bytes))
        const contentType = types[file.split('.')[1]] + (file.endsWith('.png') ? '' : '; charset=utf-8')
        res.writeHead(200,{'Content-Type':contentType})
        return res.end(bytes)
      }
      if (path === '/api/config' && req.method === 'GET') return reply(200,{configured:!!auth})
      if (path === '/api/guest' && store) {
        if (req.headers.origin && req.headers.origin !== origin) return reply(403)
        const cookie = guestCookie(req,secure)
        if (req.method==='GET') return reply(200,store.guest(cookie.token))
        if (req.method!=='POST') return reply(405)
        if (req.headers.origin!==origin) return reply(403)
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') return reply(415)
        const budget = writeBudget(req)
        if (++budget.writes>240) return reply(429)
        const body = await parseBody(req,1400000)
        if (body?.expectedRevision===0 && ++budget.creates>30) return reply(429)
        const {token,...saved} = store.saveGuest(cookie.token,body)
        if (token) res.setHeader('Set-Cookie',cookie.set(token))
        return reply(200,saved)
      }
      if (!auth) return path === '/api/session' && req.method === 'GET' ? reply(200,null) : reply(404)
      if (path.startsWith('/api/auth/')) return await handleAuth(req,res)
      const history = /^\/api\/history(?:\/([1-9]\d*))?$/.exec(path)
      if (!history && !['/api/session','/api/profile'].includes(path)) return reply(404)
      if (req.method !== 'GET' && !(path === '/api/profile' && req.method === 'POST')) return reply(405)
      if (req.headers.origin && !allowedOrigins.has(req.headers.origin)) return reply(403)
      const session = await auth.api.getSession({headers:fromNodeHeaders(req.headers)})
      const user = session?.user
      if (path === '/api/session') {
        if (!user) return reply(200,null)
        // The browser keeps the wrapped data key in its tab. This separate
        // wrapping key is available only with the current authenticated session.
        const unlockKey = createHmac('sha256',session.session.token)
          .update('Finora tab unlock v1').digest('base64')
        return reply(200,{userId:user.id,email:user.email,unlockKey})
      }
      if (!user) return reply(401)
      if (req.headers['x-finora-user'] !== user.id) return reply(403)
      if (history) return reply(200,store.history(user.id,history[1] && Number(history[1])))
      if (req.method === 'GET') {
        const {row,commitId} = store.read(user.id,Number(req.headers['x-finora-since']))
        res.setHeader('X-Finora-Commit',commitId)
        return reply(200,row)
      }
      if (!allowedOrigins.has(req.headers.origin)) return reply(403)
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415)
      const body = await parseBody(req)
      const cookie = guestCookie(req,secure)
      const {revision,commitId} = store.save(user.id,body,cookie.token)
      if (body.guestRevision) res.setHeader('Set-Cookie',cookie.set(''))
      res.setHeader('X-Finora-Commit',commitId)
      return reply(200,{revision})
    } catch (error) {
      if (res.headersSent) return res.destroy()
      return reply([400,404,409,413].includes(error.status) ? error.status : 500)
    }
  })
  if (store) {
    store.cleanup()
    const timer = setInterval(() => {
      try { store.cleanup() } catch { console.error('Finora cleanup failed') }
      limits.clear()
    },3600000).unref()
    server.once('close',()=>clearInterval(timer))
  }
  return server
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  const rawHost = process.env.HOST || '0.0.0.0'
  const host = process.env.K_SERVICE && ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(rawHost)
    ? '0.0.0.0'
    : rawHost
  const PUBLISHED_URL = 'https://taichinhrorang.ai.studio'
  const isPublished = process.env.NODE_ENV === 'production' ||
    (Boolean(process.env.K_SERVICE) && !process.env.K_SERVICE.startsWith('ais-dev-'))
  const isLoopback = value => {
    try { return ['localhost','127.0.0.1','[::1]'].includes(new URL(value).hostname) }
    catch { return false }
  }
  const hasPublicAuthURL = Boolean(process.env.BETTER_AUTH_URL) && !isLoopback(process.env.BETTER_AUTH_URL)
  const baseURL = hasPublicAuthURL
    ? process.env.BETTER_AUTH_URL
    : isPublished
      ? PUBLISHED_URL
      : (process.env.APP_URL || process.env.BETTER_AUTH_URL || 'http://127.0.0.1:'+port)
  const origin = new URL(baseURL).origin
  const trustedOrigins = [origin]
  for (const candidate of [process.env.APP_URL, isPublished ? PUBLISHED_URL : null]) {
    if (!candidate) continue
    try {
      const candidateOrigin = new URL(candidate).origin
      if (!trustedOrigins.includes(candidateOrigin)) trustedOrigins.push(candidateOrigin)
    } catch {}
  }
  const path = resolve(process.env.DATABASE_PATH || 'data/finora.sqlite')
  guardDatabase(path,process.env)
  await mkdir(dirname(path),{recursive:true,mode:0o700})
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  let auth = null
  try {
    auth = await createAuth(db,{
      ...process.env,
      BETTER_AUTH_URL:baseURL,
      TRUSTED_ORIGINS:trustedOrigins.join(',')
    })
  } catch (error) {
    if (!process.env.GOOGLE_CLIENT_ID && !process.env.GOOGLE_CLIENT_SECRET) {
      console.warn('Google OAuth not configured; starting Finora in guest-only mode.')
    } else {
      throw error
    }
  }
  const server = createServer({db,auth,origin,trustedOrigins})
  startBackups(db,process.env)
  server.listen(port,host,()=>{
    console.log(`Finora ${origin} listening on ${host}:${port}`+(auth ? ' (Google)' : ' (guest only)'))
  })
}
