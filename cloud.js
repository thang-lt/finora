(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')

  const commit = Symbol('commit')
  async function request(path, body, userId, since, guestId) {
    const headers = { Accept: 'application/json' }
    if (since) headers['X-Finora-Since'] = String(since)
    if (userId) headers['X-Finora-User'] = userId
    if (guestId) headers['X-Finora-Guest'] = guestId
    if (body) headers['Content-Type'] = 'application/json'
    let response
    try {
      response = await fetch(path, {
        method: body ? 'POST' : 'GET', headers, credentials: 'same-origin',
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000),
        body: body && JSON.stringify(body)
      })
    } catch {
      throw new Error(t("Không kết nối được máy chủ Finora. Hãy thử lại khi có mạng."))
    }
    if (response.status === 409) throw Object.assign(new Error(
      globalThis.FinoraLocale?.language==='en' ? 'Data changed. Reload before saving.' :
        'Dữ liệu đã thay đổi. Hãy tải lại trang trước khi lưu.'),{status:409})
    if (response.status === 401 || response.status === 403)
      throw Object.assign(new Error(t("Phiên đăng nhập đã thay đổi. Hãy kiểm tra tài khoản Google.")),{relock:!!userId})
    if (path === '/api/config' && response.status === 404) return {configured:false}
    if (!response.ok) throw new Error((t("Máy chủ từ chối yêu cầu (HTTP")+" ") + response.status + ').')
    if (response.status === 204) return null
    if (!response.headers.get('content-type')?.includes('application/json'))
      throw new Error(t("Trang này chưa hỗ trợ đồng bộ Finora."))
    const result=await response.json()
    const id=response.headers.get('X-Finora-Commit')
    if(id && result && typeof result==='object')Object.defineProperty(result,commit,{value:id})
    return result
  }

  async function session() {
    const result = await request('/api/session')
    if (result === null) return null
    if (!result?.userId || typeof result.userId !== 'string' || typeof result.email !== 'string')
      throw new Error(t("Không thể xác minh phiên đăng nhập."))
    return result
  }

  async function signIn() {
    const callback = new URL(location.pathname, location.origin)
    callback.searchParams.set('connect', 'google')
    callback.hash = location.hash
    const result = await request('/api/auth/sign-in/social', {
      provider: 'google', callbackURL: callback.href, disableRedirect: true,
      errorCallbackURL: location.origin + location.pathname + '?connect=failed'
    })
    const target = new URL(result.url)
    if (target.origin !== 'https://accounts.google.com') throw new Error(t("Địa chỉ đăng nhập Google không hợp lệ."))
    location.assign(target.href)
  }

  // Only ciphertext is cached across reads. A different unlocked box
  // (including after recovery) starts with a complete read.
  const cache = new WeakMap()
  const yearPurpose = (year,revision) => 'year:'+year+':'+revision

  function forUser(userId) {
    const invalid=()=>new Error(t("Hồ sơ đồng bộ không hợp lệ."))
    const header=box=>JSON.stringify(VaultPFM.validate(box.envelope))
    const purpose=(box,revision)=>'profile:'+revision+':'+header(box)
    const personal=data=>{
      const clean=StoragePFM.validate(data)
      if(clean.demo)throw invalid()
      return clean
    }

    // Legacy plaintext is accepted only during first-time enrollment.
    let previous, pending
    async function inspect(box){
      const cached=box && cache.get(box)
      const row=await request('/api/profile',undefined,userId,cached?.revision)
      if(row?.data?.format===2){
        for(const [year,part] of Object.entries(row.data.years)){
          if(part.body)continue
          const old=cached?.years[year]
          if(!old || old.revision!==part.revision)throw invalid()
          part.body=old.body
        }
      }
      if(row?.revision===0&&row.data===null)return row
      if(!Number.isSafeInteger(row?.revision)||row.revision<1)throw invalid()
      if(row.data?.vault){
        VaultPFM.validate(row.data.vault)
        if(!row.data.body)throw invalid()
      }else{
        personal(row.data)
        previous={revision:row.revision,years:{},parts:{},commit:row[commit]}
      }
      return row
    }

    async function decrypt(row,box,historical=false){
      const envelope=row.data?.vault && VaultPFM.validate(row.data.vault)
      if(box.userId!==userId||!row.data?.vault||
          (historical ? envelope.id!==box.envelope.id : JSON.stringify(envelope)!==header(box)))
        throw Object.assign(new Error(t("Bảo mật đã thay đổi. Hãy tải lại trang và mở khóa.")),{relock:true})
      // Reads of old snapshots authenticate their original envelope using
      // the currently unlocked data key. Never replace the active baseline.
      const opened=await box.open(row.data.body,purpose({envelope},row.revision))
      if(row.data.format!==2){
        const data=personal(opened)
        if(!historical)previous={revision:row.revision,years:{},parts:{},commit:row[commit]}
        return data
      }
      const years=row.data.years
      const parts={}
      if(opened.format!==2 || Object.keys(opened.index).length!==Object.keys(years).length)throw invalid()
      for(const [year,{revision,body}] of Object.entries(years)){
        const ref=opened.index[year]
        if(!ref || ref.revision!==revision || ref.iv!==body.iv ||
            !Number.isSafeInteger(revision) || revision<1 || revision>row.revision)throw invalid()
        parts[year]=await box.open(body,yearPurpose(year,revision))
      }
      const data=StoragePFM.joinYears(parts)
      if(historical)return data
      previous={revision:row.revision,years,parts,commit:row[commit]}
      cache.set(box,{revision:row.revision,years})
      return data
    }

    async function upload(data,expectedRevision,box,guest){
      if(box.userId!==userId||!Number.isSafeInteger(expectedRevision+1))throw invalid()
      const clean=personal(data)
      if(expectedRevision && previous?.revision!==expectedRevision){
        const row=await inspect(box)
        if(row.revision!==expectedRevision)throw invalid()
        if(row.data?.vault)await decrypt(row,box)
      }
      const old=previous?.revision===expectedRevision ? previous : null
      const parts=StoragePFM.splitYears(clean)
      const fingerprint=JSON.stringify([expectedRevision,old?.commit,header(box),parts,guest])
      if(pending?.fingerprint===fingerprint)return submit(pending,box)
      const changes={},years={},index={}
      const revision=expectedRevision+1
      for(const [year,part] of Object.entries(parts)){
        const json=JSON.stringify(part)
        if(old && JSON.stringify(old.parts[year])===json){
          years[year]=old.years[year]
        }else{
          const context=yearPurpose(year,revision)
          const body=await box.seal(part,context)
          if(JSON.stringify(await box.open(body,context))!==json)throw invalid()
          years[year]=changes[year]={revision,body}
        }
        index[year]={revision:years[year].revision,iv:years[year].body.iv}
      }
      for(const year of Object.keys(old?.years??{}))if(!parts[year])changes[year]=null
      const manifest={format:2,index}
      const context=purpose(box,revision)
      const body=await box.seal(manifest,context)
      if(JSON.stringify(await box.open(body,context))!==JSON.stringify(manifest) ||
          JSON.stringify(StoragePFM.joinYears(parts))!==JSON.stringify(clean))throw invalid()
      const payload={format:2,vault:box.envelope,body,years:changes}
      const bodyRequest={data:payload,expectedRevision,requestId:crypto.randomUUID()}
      if(old?.commit)bodyRequest.expectedCommitId=old.commit
      if(guest)bodyRequest.guestRevision=guest.revision
      pending={bodyRequest,guestId:guest?.id,years,parts,fingerprint}
      return submit(pending,box)
    }

    async function submit(operation,box){
      const {bodyRequest,guestId,years,parts}=operation
      const {expectedRevision}=bodyRequest
      const result=await request('/api/profile',bodyRequest,userId,undefined,guestId)
      if(result?.revision!==expectedRevision+1)throw new Error(t("Chưa xác nhận được phiên bản đã lưu."))
      previous={revision:result.revision,years,parts,commit:result[commit]}
      cache.set(box,{revision:result.revision,years})
      pending=null
      return result.revision
    }

    async function read(){
      const box=VaultPFM.box(userId)
      const row=await inspect(box)
      const data=await decrypt(row,box)
      return {revision:row.revision,data,...(row.data.format===2?{}:{legacy:true})}
    }
    async function restore(id){
      if(!Number.isSafeInteger(id)||id<1)throw invalid()
      const row=await request('/api/history/'+id,undefined,userId)
      if(row?.revision!==id)throw invalid()
      return decrypt(row,VaultPFM.box(userId),true)
    }
    return {inspect,decrypt,read,upload,restore,
      history:()=>request('/api/history',undefined,userId),
      write:(data,revision,guest)=>upload(data,revision,VaultPFM.box(userId),guest)}
  }

  globalThis.CloudPFM = Object.freeze({
    configured:async () => (await request('/api/config'))?.configured === true,
    signIn, session, forUser,
    guest:(id,payload)=>request('/api/guest',payload,undefined,undefined,id),
    signOut:() => request('/api/auth/sign-out', {})
  })
})()
