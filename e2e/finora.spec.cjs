const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
let browser
before(async()=>{
  browser=await chromium.launch({channel:process.env.FINORA_BROWSER || 'chrome'})
})
after(async()=>{

  await browser?.close()
})
function scenario(name,run,url='/app',account){
  test(name,{timeout:20000},async t=>{
    const p=await browser.newPage({baseURL:'http://127.0.0.1:43817'})
    t.after(()=>p.close())
    p.setDefaultTimeout(3000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const action=k=>p.locator('[data-action="'+k+'"]:visible').first().click()
    // Mirror server.cjs locally. Never contact a live account or sync server.
    await p.route('**/*',route=>{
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
    })
    if(account)await (await import('./account.mjs')).attach(p,t,account==='user')
    await p.goto(url)
    await run(p,action)
    assert.deepEqual(errors,[])
  })
}

async function demo(p,a){
  await a('sample')
  await p.waitForSelector('.stack-column')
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
  await p.goto('/app#assets')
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
scenario('Landing opens app',async p=>{
  await p.locator('a[href^="/app"]:visible').first().click()
  await p.waitForSelector('#main button')
},'/')
scenario('Monthly breakdown and group chart',async(p,a)=>{
  await demo(p,a)
  assert.equal(await p.locator('.stack-column').count(),12)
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
  await a('delete')
  await p.click('#confirm')
  await p.waitForSelector('#popup',{state:'hidden'})
  await p.waitForSelector('[data-action=delete]',{state:'detached'})
  await a('data')
  await a('versions')
  await p.click('#trash')
  await p.click('[data-version]:visible')
  await p.click('#recover-one')
  await p.waitForSelector('#popup',{state:'hidden'})
  await p.goto('/app#assets')
  await p.waitForSelector('tr[data-name="Tien mat"]')
})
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
  await cash(p,a)
  const upload=p.waitForResponse(r=>r.url().endsWith('/api/profile')&&r.request().method()==='POST')
  await a('synchronize')
  assert.equal((await upload).status(),200)
  const result=await p.evaluate(async()=>{
    const {userId}=await CloudPFM.session()
    const remote=CloudPFM.forUser(userId)
    const row=await remote.read()
    const stale=await fetch('/api/profile',{method:'POST',headers:{
      'content-type':'application/json','x-finora-user':userId
    },body:JSON.stringify({data:{...row.data,snapshots:[]},expectedRevision:0})})
    return {status:stale.status,row:await remote.read()}
  })
  assert.equal(result.status,409)
  assert.equal(result.row.revision,1)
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
scenario('Sync downloads remote goal and persists locally',async(p,a)=>{
  await p.getByText('test@example.com').waitFor()
  const year=await p.evaluate(async()=>{
    const {userId}=await CloudPFM.session()
    const year=new Date().getFullYear()
    await CloudPFM.forUser(userId).write({version:1,demo:false,goals:{[year]:76543210},snapshots:[]},0)
    return year
  })
  await a('synchronize')
  await p.waitForSelector('.goal-year-row')
  await p.waitForFunction(async y=>(await LocalPFM.meta()).cloudRevision===1 &&
    (await LocalPFM.read()).data.goals[y]===76543210,year)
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


