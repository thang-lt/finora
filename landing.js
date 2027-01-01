const select = selector => document.querySelector(selector)
// A preview server may still have the previous asset list loaded.
for (const image of document.querySelectorAll('.sculpture img')) {
  function usePng() {
    image.removeEventListener('error', usePng)
    image.src = new URL('growth.png', image.src).href
  }
  image.addEventListener('error', usePng)
  // This deferred script can run after the image request has already failed.
  if (image.complete && !image.naturalWidth) usePng()
}
const language = select('#language')
const menu = select('#menu')
const motion = select('#motion')
motion.onclick = () => {
  const paused = select('.hero').classList.toggle('paused')
  motion.setAttribute('aria-pressed', paused)
}
const balances = [124, 148, 141, 184, 220.9, 248.5]
const goal = 300
let index = balances.length - 1
const bars = balances.map((value, i) => {
  const bar = document.createElement('button')
  bar.style.setProperty('--height', value / goal * 100 + '%')
  bar.style.setProperty('--delay', i * 55 + 'ms')
  return select('.graph').appendChild(bar)
})

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return
    entry.target.classList.add('reveal')
    observer.disconnect()
  }, {threshold:.15})
  observer.observe(select('.graph'))
}

function updateDemo() {
  const value = balances[index]
  const en = document.documentElement.lang === 'en'
  const locale = en ? 'en-US' : 'vi-VN'
  const months = balances.map((_, i) => en
    ? new Date(2026, i, 1).toLocaleString(locale, {month:'long'})
    : 'Tháng ' + (i + 1))
  select('#period').textContent = months[index]
  select('#amount').textContent = (value * 1000000).toLocaleString(locale, {
    style:'currency', currency:'VND'
  })
  const change = select('#change')
  change.classList.toggle('down', index > 0 && value < balances[index - 1])
  if (index === 0) {
    change.textContent = en ? 'First recorded month' : 'Tháng đầu tiên ghi nhận'
  } else {
    const delta = value / balances[index - 1] - 1
    change.textContent = delta.toLocaleString(locale, {
      style:'percent', maximumFractionDigits:1, signDisplay:'always'
    }) + (en ? ' vs. last month' : ' so với tháng trước')
  }
  const progress = Math.round(value / goal * 100) + '%'
  select('#percent').textContent = progress
  select('.meter div').style.width = progress
  bars.forEach((bar, i) => {
    bar.textContent = en ? months[i].slice(0,3) : 'T' + (i + 1)
    bar.setAttribute('aria-label', months[i])
    bar.setAttribute('aria-pressed', i === index)
    bar.tabIndex = i === index ? 0 : -1
  })
}

bars.forEach((bar, i) => {
  bar.onclick = () => {
    index = i
    updateDemo()
  }
  bar.onkeydown = event => {
    const move = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:bars.length - 1}
    if (!Object.hasOwn(move, event.key)) return
    event.preventDefault()
    const next = bars[move[event.key]]
    next?.click()
    next?.focus()
  }
})

const offline = location.protocol === 'file:'
const staticLanding = !!select('a[href="Finora.html"]')
if (staticLanding && !offline) {
  document.querySelectorAll('a[href="Finora.html"]').forEach(link => link.href = '/app')
}
const translations = [...document.querySelectorAll('[data-en]:not(meta)')]
const description = select('meta[name="description"]')
if (staticLanding) {
  translations.forEach(node => node.dataset.vi = node.textContent)
  description.dataset.vi = description.content
}

function setLanguage(lang) {
  const en = lang === 'en'
  document.documentElement.lang = lang
  language.setAttribute('aria-label', en ? 'Chuyển sang tiếng Việt' : 'Switch to English')
  motion.setAttribute('aria-label', en ? 'Pause animation' : 'Tạm dừng chuyển động')
  select('#language b').textContent = lang.toUpperCase()
  if (staticLanding) {
    translations.forEach(node => node.textContent = node.dataset[lang])
    description.content = description.dataset[lang]
  }
  try {
    localStorage.setItem('finora.landing.lang', lang)
  } catch {
    if (!offline) document.querySelectorAll('a[href="/app"]').forEach(link => link.href = '/app?lang=' + lang)
  }
  updateDemo()
}

function restoreLanguage() {
  let lang = document.documentElement.lang
  if (staticLanding) {
    try { lang = localStorage.getItem('finora.landing.lang') || lang } catch { /* Local file. */ }
  }
  setLanguage(lang === 'en' ? 'en' : 'vi')
}
restoreLanguage()
addEventListener('pageshow', event => {
  if (event.persisted) restoreLanguage()
})
if (staticLanding) language.onclick = event => {
  event.preventDefault()
  setLanguage(document.documentElement.lang === 'vi' ? 'en' : 'vi')
}

function showMenu(open) {
  select('#nav').classList.toggle('open', open)
  menu.setAttribute('aria-expanded', open)
  if (open) select('#nav a').focus()
}
document.addEventListener('click', event => {
  showMenu(menu.contains(event.target) && menu.getAttribute('aria-expanded') === 'false')
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    showMenu(false)
    menu.focus()
  }
})
document.addEventListener('focusin', event => {
  if (!event.target.closest('#nav, #menu')) showMenu(false)
})
matchMedia('(max-width:850px)').addEventListener('change', () => showMenu(false))

const art = select('.art')
if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
  document.addEventListener('pointermove', event => {
    art.style.setProperty('--x', (event.clientX / innerWidth - .5) * 22 + 'px')
    art.style.setProperty('--y', (event.clientY / innerHeight - .5) * 18 + 'px')
  })
}
