const {readFile} = require('node:fs/promises')
const {join} = require('node:path')

const home = 'https://taichinhrorang.ai.studio/'
const formats = {
  'robots.txt':'text/plain',
  'sitemap.xml':'application/xml',
  'growth.webp':'image/webp'
}

// Each translated element in landing.html contains plain text only.
function renderLanding(source, english) {
  const html = source.replaceAll('href="Finora.html"', 'href="/app"')
  if (!english) return html
  return html
    .replace('<html lang="vi">', '<html lang="en">')
    .replace('href="landing.css"', 'href="/landing.css"')
    .replace('src="landing.js"', 'src="/landing.js"')
    .replaceAll('src="growth.webp"', 'src="/growth.webp"')
    .replace('rel="canonical" href="' + home + '"', 'rel="canonical" href="' + home + 'en/"')
    .replace('href="/en/" id="language" aria-label="Switch to English"', 'href="/" id="language" aria-label="Chuyển sang tiếng Việt"')
    .replace('<b>VI</b>', '<b>EN</b>')
    .replace(/data-en="([^"]*)" content="[^"]*"/g, 'content="$1"')
    .replace(/ data-en="([^"]*)">[^<]*/g, '>$1')
}

async function servePublicPage(req, res) {
  const path = req.url.split('?')[0]
  if (['/app','/index.html','/Finora.html'].includes(path)) res.setHeader('X-Robots-Tag','noindex')
  const file = path.slice(1)
  const landing = ['/', '/en/', '/en', '/landing.html'].includes(path)
  if (!landing && !Object.hasOwn(formats,file)) return false
  if (!['GET','HEAD'].includes(req.method)) {
    res.writeHead(405).end()
    return true
  }
  const query = req.url.slice(path.length)
  const params = new URLSearchParams(query)
  const lang = params.get('lang')
  if (landing && (lang === 'en' || lang === 'vi')) {
    params.delete('lang')
    const target = lang === 'en' ? '/en/' : '/'
    res.writeHead(301,{Location:target + (params.size ? '?' + params : '')}).end()
    return true
  }
  if (path === '/landing.html' || path === '/en') {
    res.writeHead(301,{Location:(path === '/en' ? '/en/' : '/') + query}).end()
    return true
  }
  if (landing) {
    const html = await readFile(join(__dirname,'landing.html'),'utf8')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end(renderLanding(html,path === '/en/'))
  } else {
    const bytes = await readFile(join(__dirname,file))
    res.setHeader('Content-Type',formats[file])
    if (file === 'growth.webp') res.setHeader('Cache-Control','public, max-age=86400')
    res.end(bytes)
  }
  return true
}

module.exports = {servePublicPage, renderLanding}
