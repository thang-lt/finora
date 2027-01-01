import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {betterAuth} from 'better-auth'
import {testUtils} from 'better-auth/plugins'
import {createAuth} from '../auth.mjs'
import {createServer} from '../server.mjs'
import {requestTo} from './http.mjs'

export async function attach(page,t,signedIn){
  const origin='http://127.0.0.1:43817'
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const auth=await createAuth(db,{
    BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only'
  })
  const request=requestTo(createServer({db,auth,origin}),origin)
  if(signedIn){
    const fixtures=betterAuth({...auth.options,plugins:[testUtils()]})
    const {test:helpers}=await fixtures.$context
    const user=await helpers.saveUser(helpers.createUser({email:'test@example.com'}))
    const {headers}=await helpers.login({userId:user.id})
    const cookies=headers.get('cookie').split(/;\s*/).map(pair=>{
      const i=pair.indexOf('=')
      return {name:pair.slice(0,i),value:pair.slice(i+1),url:origin}
    })
    await page.context().addCookies(cookies)
  }
  await page.route(origin+'/api/**',async route=>{
    const r=route.request()
    const headers=await r.allHeaders()
    delete headers.connection
    const response=await request(new URL(r.url()).pathname,{
      method:r.method(),headers,body:r.postDataBuffer()
    })
    await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
  })
}
