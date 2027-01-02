const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const {chromium,webkit,firefox}=require('playwright-core')
const channel=process.env.FINORA_BROWSER || 'chrome'
let browser
before(async()=>{
  browser=await (channel==='webkit'?webkit.launch():channel==='firefox'?firefox.launch():chromium.launch({channel}))
})
after(async()=>{

  await browser?.close()
})
function scenario(name,run,url='/app',account){
  test(name,{timeout:60000},async t=>{
    const context=await browser.newContext({baseURL:'http://127.0.0.1:43817'})
    t.after(()=>context.close())
    const p=await context.newPage()
    p.setDefaultTimeout(3000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const action=k=>p.locator('[data-action="'+k+'"]:visible').first().click()
    // Mirror server.cjs locally. Never contact a live account or sync server.
    const serve=route=>{
      const {origin,pathname}=new URL(route.request().url())
      if (origin==='http://127.0.0.1:43817' && ['/', '/en/'].includes(pathname)) {
        const source=require('node:fs').readFileSync('landing.html','utf8')
        const body=require('../public-pages.cjs').renderLanding(source,pathname==='/en/')
        return route.fulfill({contentType:'text/html; charset=utf-8',body})
      }
      const file=({'/':'landing.html','/app':'index.html'})[pathname] || pathname.slice(1)
      if(origin!=='http://127.0.0.1:43817'|| !/^[\w-]+\.(html|css|js|png|webp)$/.test(file))
        return route.fulfill({status:404})
      return route.fulfill({path:file})
    }
    await context.route('**/*',serve)
    const attach=await (await import('./account.mjs')).attach(p,t,['user','setup','transfer'].includes(account),account==='transfer')
    async function secondDevice(){
      const other=await browser.newContext({baseURL:'http://127.0.0.1:43817',viewport:{width:375,height:700}})
      t.after(()=>other.close())
      await other.route('**/*',serve)
      const page=await other.newPage()
      page.setDefaultTimeout(15000)
      page.on('pageerror',e=>errors.push(e.message))
      await attach(page,account!=='transfer')
      await page.goto(url)
      return page
    }
    await p.goto(url)
    if(account==='user'){
      p.setDefaultTimeout(15000)
      await enroll(p)
      await p.waitForSelector('#vault-lock')
    }
    await run(p,action,secondDevice,attach)
    assert.deepEqual(errors,[])
  })
}

const password='sample-only-passphrase'
// Await the IndexedDB promise in the test runner. A truthy pending promise
// from a browser polling callback does not establish that the commit finished.
async function waitForRevision(page,expected){
  const deadline=Date.now()+15000
  let revision
  do{
    revision=await page.evaluate(async()=> (await LocalPFM.meta()).cloudRevision)
    if(revision===expected)return
    await new Promise(resolve=>setTimeout(resolve,75))
  }while(Date.now()<deadline)
  assert.equal(revision,expected)
}
async function newPassword(p,value=password){
  await p.fill('#vault-new',value)
  await p.fill('#vault-repeat',value)
  await p.click('#vault-submit')
}
async function confirmRecovery(p){
  const code=await p.innerText('.vault-code')
  assert.match(code,/^[A-Za-z0-9_-]{43}$/)
  await p.check('#vault-confirm')
  await p.click('#vault-submit')
  return code
}
async function enroll(p){
  await newPassword(p)
  return confirmRecovery(p)
}
async function unlock(p,value=password){
  await p.fill('#vault-secret',value)
  await p.click('#vault-submit')
  await p.waitForSelector('#vault-lock')
}

async function demo(p,a){
  await a('sample')
  await p.waitForSelector('.stack-column',{state:'attached'})
}
async function save(p){
  await p.click('.ed-save')
  await p.waitForSelector('.ed-save',{state:'hidden'})
}
async function cash(p,a){
  await a('edit')
  await p.fill('.ed-name','Tien mat')
  await p.locator('.ed-value').pressSequentially('1000000')
  await save(p)
  const protectedProfile=await p.locator('#vault-lock').count()
  if(protectedProfile)await p.click('a[href="#assets"]')
  else await p.goto('/app#assets')
  await p.waitForSelector('tr[data-name="Tien mat"]')
}
scenario('About and contact in both languages and the packaged app',async(p,a)=>{
  const email='mailto:finora@gmail.com'
  await p.click('#nav a[href="#about"]')
  assert.equal(await p.getAttribute('#about .footer-email','href'),email)
  assert.equal(await p.textContent('#about h2'),'Khám phá')
  await p.click('#language')
  assert.equal(await p.textContent('#about h2'),'Explore')
  await p.setViewportSize({width:360,height:740})
  await p.click('footer a[href="#demo"]')
  assert.equal(new URL(p.url()).hash,'#demo')
  await p.click('.footer-base a')
  assert.equal(new URL(p.url()).hash,'#top')
  for(const path of ['/app','/Finora.html']){
    await p.goto(path)
    await a('about')
    assert.equal(await p.textContent('#dialog-title'),'About Finora')
    assert.equal(await p.getAttribute('#popup a','href'),email)
    await a('close')
    await p.waitForSelector('#popup',{state:'hidden'})
  }
},'/')
scenario('Header and footer logos return to the landing page',async p=>{
  for(const width of [1280,320]){
    await p.setViewportSize({width,height:740})
    for(const area of ['#top','#footer']){
      await p.goto('/app#assets')
      await p.click(area+' .logo svg')
      await p.waitForSelector('#features')
      assert.equal(new URL(p.url()).pathname,'/')
    }
  }
})
scenario('English search page connects to the English app and back',async p=>{
  assert.match(await p.title(),/net worth/)
  assert.match(await p.locator('meta[name="description"]').getAttribute('content'),/Track cash/)
  await p.locator('a[href="/app"]').first().click()
  await p.waitForSelector('#main button')
  assert.equal(await p.getAttribute('html','lang'),'en')
  await p.locator('.logo').first().click()
  await p.waitForSelector('#features')
  assert.equal(new URL(p.url()).pathname,'/en/')
},'/en/')
scenario('Landing artwork falls back to PNG when WebP is unavailable',async p=>{
  const images=p.locator('.sculpture img')
  const sources=()=>images.evaluateAll(async nodes=>Promise.all(nodes.map(async image=>{
    await image.decode()
    return new URL(image.currentSrc).pathname
  })))
  assert.deepEqual(await sources(),['/growth.webp','/growth.webp'])
  await p.route('**/growth.webp',route=>route.fulfill({status:404}))
  for(const path of ['/','/en/']){
    await p.goto(path)
    await p.waitForFunction(()=>document.querySelectorAll('.sculpture img[src$="growth.png"]').length===2)
    assert.deepEqual(await sources(),['/growth.png','/growth.png'])
  }
},'/')
scenario('Mobile sample stays separate from trial data',async(p,a)=>{
  await p.setViewportSize({width:375,height:720})
  await p.goto('/app?demo=1')
  await p.waitForSelector('.report-details')
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await a('start')
  await p.waitForSelector('.welcome')
  await a('data')
  assert.equal(await p.locator('#popup .settings-group').count(),5)
  await p.click('#popup [data-action=guide]')
  assert.equal(await p.locator('#popup li').count(),3)
},'/','guest')
scenario('Landing opens app',async p=>{
  await p.locator('a[href^="/app"]:visible').first().click()
  await p.waitForSelector('#main button')
},'/')
scenario('Monthly breakdown and group chart',async(p,a)=>{
  await demo(p,a)
  assert.equal(await p.locator('.stack-column').count(),12)
  await p.click('.report-details > summary')
  await p.locator('.stack-column').first().click()
  assert.equal(await p.locator('[data-breakdown]:visible').count(),1)
  await a('groupChart')
  await p.waitForSelector('#popup svg')
})
scenario('Asset search and reset',async(p,a)=>{
  await demo(p,a)
  await p.click('a[href="#assets"]')
  const rows=p.locator('tr[data-name]:visible')
  await rows.first().waitFor()
  const count=await rows.count()
  await p.fill('#asset-search','zzzz999')
  assert.equal(await rows.count(),0)
  await p.fill('#asset-search','')
  assert.equal(await rows.count(),count)
})
scenario('Cash zeros, reload and privacy',async(p,a)=>{
  await cash(p,a)
  await p.reload()
  const value=p.locator('tr[data-name] strong')
  assert.equal((await value.innerText()).replace(/\D/g,''),'1000000')
  await a('hide')
  await p.reload()
  assert.doesNotMatch(await value.innerText(),/100/)
  await a('hide')
  assert.match(await value.innerText(),/000/)
})
for(const type of ['gold','stock']){
  scenario(type+' multiple prices',async(p,a)=>{
    await a('edit')
    for(let i=1;i<=2;i++){
      if(i===2)await p.click('.ed-add')
      await p.locator('.ed-category select').last().selectOption(type)
      await p.locator('.ed-name').last().fill('Asset'+i)
      await p.locator('[data-mode=quantity]').last().click()
      await p.locator('.holding-qty').last().fill('2')
      await p.locator('.holding-price').last().fill(String(i*50000))
    }
    await save(p)
    await p.goto('/app#assets')
    for(let i=1;i<=2;i++){
      const value=await p.locator('tr[data-name="Asset'+i+'"] strong').innerText()
      assert.equal(value.replace(/\D/g,''),String(i*100000))
    }
  })
}
scenario('Annual navigation and editing grouped amounts on mobile',async(p,a)=>{
  await p.setViewportSize({width:390,height:820})
  const year=Number(await p.innerText('.annual strong'))
  await a('changeYear')
  assert.equal(await p.innerText('.annual strong'),String(year-1))
  await a('goal')
  const field=p.locator('#amount')
  await field.pressSequentially('568000000')
  assert.equal(await field.inputValue(),'568.000.000')
  await field.press('Home')
  await field.press('ArrowRight')
  await field.press('9')
  assert.equal(await field.inputValue(),'5.968.000.000')
  await field.press('Backspace')
  assert.equal(await field.inputValue(),'568.000.000')
  await field.press('Enter')
  await p.waitForSelector('.goal-year-row')
  assert.match(await p.innerText('.target'),/568.000.000/)
},'/app#goals')
scenario('Year goal survives reload',async(p,a)=>{
  await a('goal')
  await p.fill('#amount','75000000')
  await p.press('#amount','Enter')
  await p.waitForSelector('#popup',{state:'hidden'})
  await p.reload()
  await p.waitForSelector('.goal-year-row')
  assert.match(await p.innerText('#main'),/75[.,]000[.,]000/)
},'/app#goals')
for(const format of ['json','csv']){
  scenario('Export '+format,async(p,a)=>{
    await cash(p,a)
    await a('data')
    const download=p.waitForEvent('download')
    await p.click('#popup [data-action='+format+']')
    await p.click('#vault-submit')
    const body=await require('node:fs/promises').readFile(await (await download).path(),'utf8')
    assert.match(body,/Tien mat/)
    await p.reload()
    await a('data')
    await p.setInputFiles('#file',{name:'backup.'+format,mimeType:'text/plain',buffer:Buffer.from(body)})
    await p.waitForSelector('#import-replace')
    if(format==='json')assert.equal(JSON.parse(body).snapshots[0].items[0].value,1000000)
  })
}
scenario('Mobile language persists',async(p,a)=>{
  await p.setViewportSize({width:390,height:844})
  const lang=await p.getAttribute('html','lang')
  await a('language')
  await p.waitForFunction(l=>document.documentElement.lang!==l,lang)
  await p.reload()
  await p.waitForSelector('#main button')
  assert.notEqual(await p.getAttribute('html','lang'),lang)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
})
for(const extension of ['csv','json']){
  scenario('Reject invalid '+extension,async(p,a)=>{
    const chooser=p.waitForEvent('filechooser')
    await a('pickImport')
    await (await chooser).setFiles({name:'broken.'+extension,mimeType:'text/plain',buffer:Buffer.from('invalid{')})
    await p.waitForSelector('#toast.show')
    await p.reload()
    await p.waitForSelector('[data-action=sample]')
  })
}
scenario('Delete and recover a month',async(p,a)=>{
  await cash(p,a)
  await p.click('a[href="#history"]')
  await p.locator('.month-actions > summary').first().click()
  await a('delete')
  await p.click('#confirm')
  await p.waitForSelector('#popup',{state:'hidden'})
  await p.waitForSelector('[data-action=delete]',{state:'detached'})
  await a('data')
  await a('versions')
  await p.waitForSelector('[data-version]')
  await p.click('[data-version]:visible')
  await p.click('#recover-one')
  await p.waitForSelector('#popup',{state:'hidden'})
  await p.reload()
  await p.waitForSelector('#vault-lock')
  await p.click('a[href="#assets"]')
  await p.waitForSelector('tr[data-name="Tien mat"]')
},'/app','user')
scenario('Exit sample keeps personal profile',async(p,a)=>{
  await cash(p,a)
  await a('data')
  await p.click('#popup [data-action=sample]')
  await p.waitForSelector('[data-action=start]')
  await a('start')
  await p.waitForSelector('[data-action=start]',{state:'detached'})
  await p.goto('/app#assets')
  await p.waitForSelector('tr[data-name="Tien mat"]')
  assert.equal(await p.locator('tr[data-name]').count(),1)
})
scenario('Editor remove and undo',async(p,a)=>{
  await a('edit')
  await p.fill('.ed-name','SJC')
  await p.click('.ed-add')
  await p.locator('.ed-remove').first().click()
  assert.equal(await p.locator('.ed-name').count(),1)
  await p.click('.ed-undo')
  assert.equal(await p.locator('.ed-name').first().inputValue(),'SJC')
})
scenario('Month picker crosses year boundary',async(p,a)=>{
  await a('month')
  const year=Number(await p.inputValue('#year'))
  await a('priorYear')
  assert.equal(Number(await p.inputValue('#year')),year-1)
  await a('nextYear')
  assert.equal(Number(await p.inputValue('#year')),year)
})


scenario('Google starts OAuth with Finora callback',async(p,a)=>{
  await p.route('https://accounts.google.com/**',r=>r.fulfill({body:'Google fixture'}))
  const pending=p.waitForRequest('**/api/auth/sign-in/social')
  await a('synchronize')
  const body=(await pending).postDataJSON()
  assert.equal(body.provider,'google')
  assert.equal(body.callbackURL,'http://127.0.0.1:43817/app?connect=google#assets')
  await p.waitForURL('https://accounts.google.com/**')
  assert.ok(new URL(p.url()).searchParams.get('state'))
},'/app#assets','guest')

scenario('Google cancellation clears callback parameters',async p=>{
  await p.waitForSelector('#toast.show')
  assert.match(await p.innerText('#toast'),/Google/)
  assert.equal(new URL(p.url()).search,'')
},'/app?connect=failed&error=denied&error_description=test','guest')

scenario('Sync uploads cash and rejects stale revision',async(p,a)=>{
  await p.getByText('test@example.com').waitFor()
  const upload=p.waitForResponse(r=>r.url().endsWith('/api/profile')&&r.request().method()==='POST')
  await cash(p,a)
  assert.equal((await upload).status(),200)
  const result=await p.evaluate(async()=>{
    const {userId}=await CloudPFM.session()
    const remote=CloudPFM.forUser(userId)
    const row=await remote.inspect()
    const stale=await fetch('/api/profile',{method:'POST',headers:{
      'content-type':'application/json','x-finora-user':userId
    },body:JSON.stringify({data:row.data,expectedRevision:1})})
    return {status:stale.status,row:await remote.read(),wire:JSON.stringify(row.data)}
  })
  assert.equal(result.status,409)
  assert.equal(result.row.revision,2)
  assert.doesNotMatch(result.wire,/Tien mat|snapshots|goals|1000000/)
  assert.equal(result.row.data.snapshots[0].items[0].value,1000000)
},'/app','user')

scenario('Telex composition preserves spaces, accents and zeroes',async(p,a)=>{
  await a('edit')
  const ime=await p.context().newCDPSession(p)
  const name=p.locator('.ed-name')
  await name.focus()
  for(const [raw,word] of [['Tieengs','Tiếng'],['Vieetj','Việt']]){
    for(const text of [raw,word]){
      await ime.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length})
    }
    await ime.send('Input.insertText',{text:word})
    await p.keyboard.press('Space')
  }
  await p.keyboard.type('2027')
  assert.equal(await name.inputValue(),'Tiếng Việt 2027')
  await p.focus('.ed-value')
  await ime.send('Input.imeSetComposition',{text:'1000',selectionStart:4,selectionEnd:4})
  await ime.send('Input.insertText',{text:'1000'})
  await p.keyboard.press('0')
  await save(p)
  await p.reload()
  await p.click('a[href="#assets"]')
  const row=p.locator('tr[data-name="Tiếng Việt 2027"] strong')
  assert.equal((await row.innerText()).replace(/\D/g,''),'10000')
})
scenario('Reload reads remote goal from SQLite',async(p,a)=>{
  await p.getByText('test@example.com').waitFor()
  const year=await p.evaluate(async()=>{
    const {userId}=await CloudPFM.session()
    const year=new Date().getFullYear()
    await CloudPFM.forUser(userId).write({version:1,demo:false,goals:{[year]:76543210},snapshots:[]},1)
    return year
  })
  await a('synchronize')
  await p.waitForSelector('.goal-year-row')
  await waitForRevision(p,2)
  assert.equal(await p.evaluate(async y=>(await LocalPFM.read()).data.goals[y],year),76543210)
  await p.reload()
  await p.waitForSelector('.goal-year-row')
  assert.match(await p.innerText('#main'),/76[.,]543[.,]210/)
},'/app#goals','user')

scenario('Google account logout revokes session',async(p,a)=>{
  await p.getByText('test@example.com').waitFor()
  await a('sync')
  const loaded=p.waitForEvent('load')
  await p.click('#disconnect')
  await loaded
  await p.waitForSelector('.identity')
  assert.equal(await p.evaluate(()=>CloudPFM.session()),null)
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('finora.vault.session.v1')),null)
  assert.doesNotMatch(await p.innerText('.identity'),/test@example.com/)
},'/app','user')

scenario('Google rejects unexpected redirect origin',async(p,a)=>{
  await p.route('**/api/auth/sign-in/social',r=>r.fulfill({json:{url:'https://example.org/'}}))
  await a('synchronize')
  await p.waitForSelector('#toast.show')
  assert.match(await p.innerText('#toast'),/Google/)
  assert.equal(new URL(p.url()).pathname,'/app')
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('finora.connectAt')),null)
},'/app','guest')

async function storageContents(p){
  return p.evaluate(async()=>JSON.stringify({db:await indexedDB.databases(),local:{...localStorage},session:{...sessionStorage}}))
}

scenario('Guest transfer via Google callback consumes temporary profile only after confirmation',async(p,a,other,attach)=>{
  await cash(p,a)
  assert.doesNotMatch(await storageContents(p),/Tien mat|snapshots|pfm.data.v1/)
  await attach(p,true)
  await p.goto('/app?connect=google')
  await enroll(p)
  await p.click('#move-guest')
  assert.equal((await p.evaluate(()=>LocalPFM.guest())).revision,1)
  await p.click('#import-first')
  await waitForRevision(p,2)
  assert.equal(await p.evaluate(()=>LocalPFM.guest()),null)
  await p.reload()
  await p.waitForSelector('#vault-lock')
  assert.equal(await p.evaluate(()=>LocalPFM.read().data.snapshots[0].items[0].value),1000000)
  assert.deepEqual(await p.evaluate(()=>indexedDB.databases()),[])
},'/app','transfer')

scenario('Encrypted backup round trip, incorrect password and authenticated damage',async(p,a)=>{
  p.setDefaultTimeout(10000)
  await cash(p,a)
  await a('data')
  const download=p.waitForEvent('download')
  await p.click('#popup [data-action=backup]')
  await newPassword(p)
  const file=await download
  assert.match(file.suggestedFilename(),/\.finora$/)
  const content=await require('node:fs/promises').readFile(await file.path(),'utf8')
  assert.doesNotMatch(content,/Tien mat|sample-only-passphrase|snapshots/)
  const bad=JSON.parse(content)
  bad.body.ct=(bad.body.ct[0]==='A'?'B':'A')+bad.body.ct.slice(1)
  const select=buffer=>p.setInputFiles('#file',{name:'saved.finora',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)})
  const attempt=async value=>{
    await p.fill('#vault-secret',value)
    await p.click('#vault-submit')
    await p.waitForSelector('.vault-panel [role=alert]:not(:empty)')
  }
  await select(JSON.stringify(bad))
  await attempt(password)
  await p.click('#vault-cancel')
  await select(content)
  await attempt('incorrect passphrase')
  await p.fill('#vault-secret',password)
  await p.click('#vault-submit')
  await p.waitForSelector('#import-replace')
})

scenario('Account password change preserves amounts and reload discards RAM drafts',async(p,a)=>{
  await cash(p,a)
  await waitForRevision(p,2)
  await a('data')
  await a('password')
  await p.fill('#vault-secret',password)
  await newPassword(p,'a new passphrase')
  await confirmRecovery(p)
  await p.waitForSelector('#vault-secret')
  await unlock(p,'a new passphrase')
  await p.waitForSelector('tr[data-name="Tien mat"]')
  await a('edit')
  await p.click('.ed-modify')
  await p.locator('.ed-name').first().fill('private draft')
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('finora.draft.'))),false)
  assert.doesNotMatch(await storageContents(p),/private draft|Tien mat|snapshots/)
  await p.evaluate(()=>{
    const now=Date.now()
    Date.now=()=>now+901000
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await p.locator('#vault-secret').count(),0)
  await p.reload()
  await p.waitForSelector('#vault-lock')
  await p.click('#vault-lock')
  await p.waitForSelector('#vault-secret')
  assert.doesNotMatch(await p.innerText('body'),/private draft|Tien mat/)
  await unlock(p,'a new passphrase')
  await a('edit')
  assert.equal(await p.locator('.ed-resume:visible').count(),0)
},'/app','user')

scenario('Setup failure leaves the account closed and retryable without plaintext POST',async p=>{
  p.setDefaultTimeout(12000)
  const requests=[]
  await p.route('**/api/profile',route=>{
    if(route.request().method()!=='POST')return route.fallback()
    requests.push(route.request().postData())
    return route.abort('failed')
  })
  await newPassword(p,'weak')
  await p.waitForSelector('.vault-panel [role=alert]:not(:empty)')
  await newPassword(p)
  await p.waitForSelector('#vault-confirm')
  await p.click('#vault-submit')
  assert.equal(requests.length,0)
  const code=await confirmRecovery(p)
  await p.waitForSelector('.vault-panel [role=alert]:not(:empty)')
  assert.equal(requests.length,1)
  assert.ok(!requests[0].includes(password)&&!requests[0].includes(code))
  assert.doesNotMatch(requests[0],/goals|snapshots/)
  assert.equal(await p.innerText('#main'),'')
  await p.unroute('**/api/profile')
  await p.click('#vault-submit')
  await enroll(p)
  await p.waitForSelector('#vault-lock')
},'/app','setup')

scenario('Manual lock clears open account tabs',async(p,a,secondDevice,attach)=>{
  const other=await p.context().newPage()
  await attach(other,false)
  await other.goto('/app')
  await unlock(other)
  await p.click('#vault-lock')
  await Promise.all([p,other].map(page=>page.waitForSelector('#vault-secret')))
},'/app','user')

scenario('Corrupted server payload stops unlock without persistent finance data',async(p,a)=>{
  await cash(p,a)
  await waitForRevision(p,2)
  const row=await p.evaluate(async()=>CloudPFM.forUser((await CloudPFM.session()).userId).inspect())
  row.data.body.iv='AAAAAAAAAAAAAAAA'
  await p.route('**/api/profile',route=>route.fulfill({json:row}))
  await p.reload()
  await p.fill('#vault-secret',password)
  await p.click('#vault-submit')
  await p.waitForSelector('.vault-panel [role=alert]:not(:empty)')
  assert.doesNotMatch(await p.innerText('body'),/Tien mat/)
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('finora.vault.session.v1')),null)
  await p.unroute('**/api/profile')
  await p.reload()
  await unlock(p)
  await p.waitForSelector('tr[data-name="Tien mat"]')
},'/app','user')

scenario('A new login for the same account cannot resume the old tab key',async(p,a,other,attach)=>{
  await p.context().clearCookies()
  await attach(p,true)
  await p.reload()
  await p.waitForSelector('#vault-secret')
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('finora.vault.session.v1')),null)
  await unlock(p)
},'/app','user')

scenario('Packaged app reads the same encrypted guest on the server',async(p,a)=>{
  await cash(p,a)
  await p.goto('/Finora.html#assets')
  await p.waitForSelector('tr[data-name="Tien mat"]')
  assert.deepEqual(await p.evaluate(()=>indexedDB.databases()),[])
})

scenario('Network failure keeps editor open without local persistence',async(p,a)=>{
  await p.route('**/api/guest',r=>r.abort())
  await a('edit')
  await p.fill('.ed-name','network draft')
  await p.locator('.ed-value').pressSequentially('450')
  await p.click('.ed-save')
  await p.waitForFunction(()=>!LocalPFM.busy())
  assert.equal(await p.locator('.ed-name').inputValue(),'network draft')
  assert.equal(await p.evaluate(()=>LocalPFM.read().revision),0)
  assert.doesNotMatch(await storageContents(p),/network draft/)
  await p.unroute('**/api/guest')
  await save(p)
})

scenario('Two new devices race to enroll, loser cannot overwrite the winning vault',async(p,a,secondDevice)=>{
  p.setDefaultTimeout(15000)
  const other=await secondDevice()
  await Promise.all([newPassword(p),newPassword(other,'second test passphrase')])
  await confirmRecovery(p)
  await p.waitForSelector('#vault-lock')
  await confirmRecovery(other)
  await other.waitForSelector('.vault-panel [role=alert]:not(:empty)')
  assert.equal(await other.innerText('#main'),'')
  await other.reload()
  await unlock(other)
  assert.equal(await other.evaluate(async()=> (await LocalPFM.meta()).cloudRevision),1)
},'/app','setup')

scenario('Server committed an upload but the client lost the response, retry is idempotent',async(p,a)=>{
  await p.evaluate(()=>{
    const fetch=window.fetch
    window.fetch=async(path,init)=>{
      const response=await fetch(path,init)
      if(path==='/api/profile'&&init.method==='POST'&&response.ok){
        window.fetch=fetch
        throw new TypeError('Simulated lost response')
      }
      return response
    }
  })
  await a('edit')
  await p.fill('.ed-name','Tien mat')
  await p.locator('.ed-value').pressSequentially('1000000')
  await p.click('.ed-save')
  await p.waitForSelector('.ed-error:not(:empty)')
  assert.equal(await p.evaluate(()=>LocalPFM.read().revision),1)
  await save(p)
  await waitForRevision(p,2)
  const remote=await p.evaluate(async()=>CloudPFM.forUser((await CloudPFM.session()).userId).read())
  assert.equal(remote.revision,2)
  assert.equal(remote.data.snapshots.length,1)
  assert.equal(remote.data.snapshots[0].items[0].value,1000000)
},'/app','user')


scenario('Read-only legacy import preserves local source',async(p,a)=>{
  const raw=JSON.stringify({version:1,demo:false,goals:{2020:9999},snapshots:[]})
  await p.evaluate(value=>localStorage.setItem('pfm.data.v1',value),raw)
  await a('data')
  await a('legacy')
  await p.click('[data-legacy]')
  await p.click('#import-first')
  await p.waitForFunction(()=>LocalPFM.read().data?.goals[2020]===9999)
  assert.equal(await p.evaluate(()=>localStorage.getItem('pfm.data.v1')),raw)
})

scenario('Ten years survive encrypted export, CSV replacement and encrypted restore',async p=>{
  const data={version:1,demo:false,goals:{2027:10000000},snapshots:Array.from({length:120},(_,i)=>({
    month:new Date(Date.UTC(2016,i,1)).toISOString().slice(0,7),
    items:[{id:'deposit',category:'bank',name:'Annual deposit',value:100000+i}]
  }))}
  const select=async(name,body)=>{
    await p.click('[data-action=data]:visible')
    await p.setInputFiles('#file',{name,mimeType:'application/octet-stream',buffer:Buffer.from(body)})
  }
  await select('ten.json',JSON.stringify(data))
  await p.click('#import-first')
  await waitForRevision(p,2)
  await p.click('[data-action=data]:visible')
  const download=p.waitForEvent('download')
  await p.click('#popup [data-action=backup]')
  await newPassword(p)
  const bytes=await require('node:fs/promises').readFile(await (await download).path())
  assert.ok(!bytes.includes('Annual deposit'))
  const csv=await p.evaluate(d=>StoragePFM.toCSV({...d,goals:{},snapshots:d.snapshots.slice(-1)}),data)
  await p.reload()
  await p.waitForSelector('#vault-lock')
  await select('single.csv',csv)
  await p.click('#import-replace')
  await p.click('#confirm')
  await waitForRevision(p,3)
  const read=()=>p.evaluate(async()=>CloudPFM.forUser((await CloudPFM.session()).userId).read())
  assert.equal((await read()).data.snapshots.length,1)
  await select('full.finora',bytes)
  await p.fill('#vault-secret',password)
  await p.click('#vault-submit')
  await p.click('#import-replace')
  await p.click('#confirm')
  await waitForRevision(p,4)
  assert.deepEqual((await read()).data,data)
  assert.deepEqual(await p.evaluate(async()=>(await LocalPFM.read()).data),data)
},'/app','user')

scenario('Stale second device preserves form and cannot overwrite current years',async(p,a,secondDevice)=>{
  const mobile=await secondDevice()
  await unlock(mobile)
  await cash(p,a)
  await mobile.locator('[data-action=edit]:visible').first().click()
  await mobile.fill('.ed-name','Stale change')
  await mobile.locator('.ed-value').pressSequentially('999')
  await mobile.click('.ed-save')
  await mobile.waitForSelector('.ed-error:not(:empty)')
  assert.equal(await mobile.inputValue('.ed-name'),'Stale change')
  await mobile.reload()
  await mobile.waitForSelector('#vault-lock')
  assert.equal(await mobile.evaluate(()=>LocalPFM.read().data.snapshots[0].items[0].value),1000000)
},'/app','user')

scenario('Revoked session locks the account on next write',async(p,a)=>{
  await p.route('**/api/profile',r=>r.fulfill({status:401,json:{}}),{times:1})
  await a('edit')
  await p.fill('.ed-name','Revoked session')
  await p.locator('.ed-value').pressSequentially('1500')
  await p.click('.ed-save')
  await p.waitForSelector('#vault-secret')
  assert.doesNotMatch(await p.innerText('body'),/Revoked session/)
  assert.doesNotMatch(await storageContents(p),/Revoked session/)
},'/app','user')

scenario('Annual legacy account import verifies original IndexedDB packets and preserves them',async(p,a)=>{
  await p.evaluate(async()=>{
    const {userId}=await CloudPFM.session()
    const slot='account:'+userId, key='year:'+slot+':2020:'+crypto.randomUUID()
    const box=VaultPFM.box(userId)
    const packet=await box.seal({goal:8765,snapshots:[]},key)
    const sealed=await box.seal({annual:2,row:{raw:{2020:key}}},'annual:'+slot)
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open('finora',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('profile')
      req.onsuccess=()=>{
        const tx=req.result.transaction('profile','readwrite')
        tx.objectStore('profile').put(packet,key)
        tx.objectStore('profile').put({annual:2,sealed},slot)
        tx.oncomplete=()=>{req.result.close();resolve()}
        tx.onabort=()=>reject(tx.error)
      }
    })
  })
  await a('data')
  await a('legacy')
  await p.click('[data-legacy]')
  await p.click('#import-first')
  await waitForRevision(p,2)
  await p.reload()
  await p.waitForSelector('#vault-lock')
  assert.equal(await p.evaluate(()=>LocalPFM.read().data.goals[2020]),8765)
  assert.equal(await p.evaluate(async()=>(await (await LegacyPFM.list((await CloudPFM.session()).userId))[0].read()).goals[2020]),8765)
},'/app','user')

test('HTTP script policy permits guest encryption on both entry points',async t=>{
  const {createServer}=await import('../server.mjs')
  const {requestTo}=await import('./http.mjs')
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(':memory:')
  const origin='http://127.0.0.1:43817'
  const server=createServer({db,origin})
  const request=requestTo(server,origin)
  const page=await browser.newPage({baseURL:origin})
  t.after(async()=>{await page.close();server.close();db.close()})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(/violates.*policy/i.test(msg.text()))errors.push(msg.text())})
  await page.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url())
    if(url.origin!==origin)return route.abort()
    const response=await request(url.pathname,{method:r.method(),headers:await r.allHeaders(),body:r.postDataBuffer()})
    const headers=Object.fromEntries(response.headers)
    delete headers['transfer-encoding']
    await route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())})
  })
  await page.goto(origin+'/app')
  await cash(page,k=>page.locator('[data-action="'+k+'"]:visible').first().click())
  await page.goto(origin+'/Finora.html#assets')
  await page.waitForSelector('tr[data-name="Tien mat"]')
  assert.deepEqual(errors,[])
})

scenario('Seven-character vault password enrolls and stays unlocked on return from landing',async p=>{
  await newPassword(p,'123456');
  await p.waitForSelector('.vault-panel [role=alert]:not(:empty)');
  await newPassword(p,'1234567');
  await confirmRecovery(p);
  await p.waitForSelector('#vault-lock');
  await p.goto('/');
  await p.goto('/app');
  await p.waitForSelector('#vault-lock');
  assert.equal(await p.locator('#vault-secret').count(),0);
},'/app','setup');
