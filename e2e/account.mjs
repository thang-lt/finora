import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {betterAuth} from 'better-auth'
import {testUtils} from 'better-auth/plugins'
import {createAuth} from '../auth.mjs'
import {createServer} from '../server.mjs'
import {requestTo} from './http.mjs'

export async function attach(page,t,signedIn,initialGuest=false){
  const origin='http://127.0.0.1:43817'
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const auth=await createAuth(db,{
    BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only'
  })
  const request=requestTo(createServer({db,auth,origin}),origin)
  let helpers,user
  if(signedIn){
    const fixtures=betterAuth({...auth.options,plugins:[testUtils()]})
    helpers=(await fixtures.$context).test
    user=await helpers.saveUser(helpers.createUser({email:'test@example.com'}))
  }
  async function connect(page,login=signedIn){
    await page.route(origin+'/api/**',route=>handle(route,page))
    if(!login)return
    const {headers}=await helpers.login({userId:user.id})
    const cookies=headers.get('cookie').split(/;\s*/).map(pair=>{
      const i=pair.indexOf('=')
      return {name:pair.slice(0,i),value:pair.slice(i+1),url:origin}
    })
    await page.context().addCookies(cookies)
  }
  async function handle(route,page){
    const r=route.request()
    const headers=await r.allHeaders()
    // WebKit intercepts requests before the network process attaches cookies.
    // Read the current same-origin test jar, including any sign-out or expiry.
    if(!headers.cookie&&page.context().browser().browserType().name()==='webkit'){
      const jar=await page.context().cookies(r.url())
      headers.cookie=jar.map(c=>c.name+'='+c.value).join('; ')
    }
    delete headers.connection
    const response=await request(new URL(r.url()).pathname,{
      method:r.method(),headers,body:r.postDataBuffer()
    })
    const forwarded=Object.fromEntries(response.headers)
    delete forwarded['transfer-encoding']
    await route.fulfill({status:response.status,headers:forwarded,body:await response.text()})
  }
  await connect(page,signedIn&&!initialGuest)
  return connect
}
