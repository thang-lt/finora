import http from 'node:http'
import {mkdir, readFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fromNodeHeaders, toNodeHandler} from 'better-auth/node'
import {createAuth} from './auth.mjs'
import {createProfiles} from './profiles.mjs'

import {servePublicPage} from './public-pages.cjs'

const assets = new Set([
  'landing.css','landing.js','growth.png',
  'index.html','Finora.html','style.css','responsive.css','editor.css','design.css','holdings.css',
  'locale.js','model.js','numeric-input.js','holdings.js','storage.js','shared.js','charts.js','overview.js',
  'editor.js','views.js','local.js','cloud.js','sync.js','sync-ui.js','import-ui.js','app.js'
])
const types = {html:'text/html',css:'text/css',js:'text/javascript',png:'image/png'}

async function parseBody(req) {
  const max = 16 * 1024 * 1024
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
  const profiles = auth && createProfiles(db)
  const handleAuth = auth && toNodeHandler(auth)
  return http.createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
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
        const contentType = types[file.split('.')[1]] + (file.endsWith('.png') ? '' : '; charset=utf-8')
        res.writeHead(200,{'Content-Type':contentType})
        return res.end(bytes)
      }
      if (path === '/api/config' && req.method === 'GET') return reply(200,{configured:!!auth})
      if (!auth) return path === '/api/session' && req.method === 'GET' ? reply(200,null) : reply(404)
      if (path.startsWith('/api/auth/')) return await handleAuth(req,res)
      if (!['/api/session','/api/profile'].includes(path)) return reply(404)
      if (req.method !== 'GET' && !(path === '/api/profile' && req.method === 'POST')) return reply(405)
      if (req.headers.origin && !allowedOrigins.has(req.headers.origin)) return reply(403)
      const session = await auth.api.getSession({headers:fromNodeHeaders(req.headers)})
      const user = session?.user
      if (path === '/api/session') return reply(200,user ? {userId:user.id,email:user.email} : null)
      if (!user) return reply(401)
      if (req.headers['x-finora-user'] !== user.id) return reply(403)
      if (req.method === 'GET') return reply(200,profiles.read(user.id))
      if (!allowedOrigins.has(req.headers.origin)) return reply(403)
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415)
      const body = await parseBody(req)
      const revision = profiles.write(user.id,body?.data,body?.expectedRevision)
      return reply(200,{revision})
    } catch (error) {
      if (res.headersSent) return res.destroy()
      return reply([400,409,413].includes(error.status) ? error.status : 500)
    }
  })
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
      console.warn('Google OAuth not configured; starting Finora in local-only mode.')
    } else {
      throw error
    }
  }
  createServer({db,auth,origin,trustedOrigins}).listen(port,host,()=>{
    console.log(`Finora ${origin} listening on ${host}:${port}`+(auth ? ' (Google)' : ' (local only)'))
  })
}
