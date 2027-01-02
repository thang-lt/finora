(() => {
  'use strict'
  const {language}=FinoraLocale
  const tr=(vi,en)=>language==='en'?en:vi
  const {escape,icon}=PFM
  const vault=VaultPFM
  const retry=tr('Tải lại trang','Reload page')
  const cancel=tr('Hủy','Cancel')
  const enter=tr('Mở khóa','Unlock')
  const change=tr('Đổi mật khẩu Finora','Change Finora password')
  const recovery=tr('Mã khôi phục đã lưu','Saved recovery code')
  const pass=tr('Mật khẩu Finora','Finora password')
  const filePass=tr('Mật khẩu tệp sao lưu','Backup file password')
  const passwordFields=(label=tr('Mật khẩu Finora mới','New Finora password'))=>
    field('new',label+tr(' · ít nhất 7 ký tự',' · at least 7 characters'))+
    field('repeat',tr('Nhập lại mật khẩu','Confirm password'))
  const field=(id,label)=>`<label>${label}<input type="password" id="vault-${id}" autocomplete="off" required maxlength="2048"></label>`
  const check=label=>`<label class="vault-check"><input type="checkbox" required id="vault-confirm">${label}</label>`
  const action=(id,label)=>`<button type="button" class="link" id="vault-${id}">${label}</button>`
  const exit=action('logout',tr('Đăng xuất Google','Sign out of Google'))
  const invalid=tr('Không mở được dữ liệu. Kiểm tra mật khẩu, mã khôi phục hoặc bản sao lưu.','Cannot unlock. Check your password, recovery code or backup.')
  const pause=tr('Đang xử lý…','Working…')
  const migrationError=error=>error.name==='QuotaExceededError'
    ?tr('Không đủ chỗ để hoàn tất mã hóa. Dữ liệu cũ có thể vẫn chưa mã hóa. Đừng xóa dữ liệu Finora. Hãy giải phóng dung lượng rồi thử lại.',
        'Not enough storage to finish encryption. Existing data may still be unencrypted. Keep Finora data, free up space and retry.')
    :error.message||invalid
  const channel=globalThis.BroadcastChannel?new BroadcastChannel('finora-vault'):null
  const sessionSlot='finora.vault.session.v1'
  const lockSlot='finora.lock'
  const lockMarker=()=>localStorage.getItem(lockSlot)
  function forgetSession(){
    try{sessionStorage.removeItem(sessionSlot)}catch{}
  }
  let active,closing=false,discarded=false
  addEventListener('pagehide',event=>{
    if(event.persisted||active||document.querySelector('.vault-panel')){
      discarded=true
      LocalPFM.clear?.(); vault.lock()
      document.body.replaceChildren()
    }
  })
  addEventListener('pageshow',e=>{if(e.persisted&&discarded)location.reload()})
  const byId=id=>document.getElementById('vault-'+id)
  function lock(broadcast=true){
    if(closing)return
    closing=true
    forgetSession()
    if(broadcast){
      channel?.postMessage('lock')
      try{localStorage.setItem(lockSlot,crypto.randomUUID())}catch{}
    }
    LocalPFM.clear?.(); vault.lock()
    document.body.replaceChildren()
    location.reload()
  }
  if(channel)channel.onmessage=()=>lock(false)
  addEventListener('storage',e=>{if(e.key===lockSlot&&active)lock(false)})

  // Use a separate modal above the editor or backup dialog. Never submit a
  // password to a URL, persist its value or leave it in a closed dialog.
  function panel({title,html='',submit,run,buttons={},optional=false,step,enrolling=false}){
    return new Promise(resolve=>{
      const node=document.createElement('dialog')
      node.className='vault-panel'
      node.setAttribute('aria-labelledby','vault-title')
      const total=enrolling?3:2
      const position=enrolling?step+1:step
      const stage=step?tr('Bước '+position+' / '+total,'Step '+position+' of '+total):''
      node.innerHTML=`<form><div class="vault-mark">${icon('lock',18)} Finora
        ${step?`<span class="vault-stage">${stage}</span>`:''}</div>
        ${step?`<div class="vault-progress" aria-hidden="true"><i></i>${enrolling?'<i></i>':''}<i class="${step===2?'complete':''}"></i></div>`:''}
        <h2 id="vault-title">${title}</h2><fieldset>${html}
        <button class="btn primary" id="vault-submit">${submit}</button>
        ${Object.entries(buttons).map(([id,label])=>action(id,label)).join('')}
        ${optional?action('cancel',cancel):''}</fieldset><div role="alert"></div></form>`
      document.body.append(node)
      const form=node.querySelector('form'),group=form.querySelector('fieldset')
      const error=form.querySelector('[role=alert]')
      for(const input of group.querySelectorAll('input[type=password]')){
        const toggle=document.createElement('button')
        toggle.type='button'
        toggle.className='link vault-toggle'
        const updateToggle=()=>{
          const hidden=input.type==='password'
          toggle.innerHTML=icon(hidden?'eye':'hidden',20)
          toggle.setAttribute('aria-label',hidden?tr('Hiện mật khẩu','Show password'):tr('Ẩn mật khẩu','Hide password'))
        }
        updateToggle()
        toggle.setAttribute('aria-controls',input.id)
        toggle.onclick=()=>{
          input.type=input.type==='password'?'text':'password'
          updateToggle()
        }
        const wrapper=document.createElement('span')
        wrapper.className='vault-password'
        input.replaceWith(wrapper)
        wrapper.append(input,toggle)
      }
      const download=node.querySelector('#vault-download')
      if(download)download.onclick=()=>{
        const link=document.createElement('a')
        link.download='Finora-recovery.txt'
        link.href=URL.createObjectURL(new Blob([node.querySelector('.vault-code').textContent],{type:'text/plain'}))
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      }
      const copy=node.querySelector('#vault-copy')
      if(copy)copy.onclick=async()=>{
        const code=node.querySelector('.vault-code')
        const status=node.querySelector('#vault-copy-status')
        try{
          await navigator.clipboard.writeText(code.textContent)
          status.textContent=tr('Đã sao chép. Dán mã vào nơi cất giữ an toàn.','Copied. Paste it somewhere safe.')
        }catch{
          const selection=getSelection()
          selection?.selectAllChildren(code)
          status.textContent=tr('Hãy sao chép thủ công hoặc ghi lại mã.','Copy the code manually or write it down.')
        }
      }
      const timeout=setTimeout(()=>location.reload(),15*60*1000)
      const done=value=>{clearTimeout(timeout);node.close();node.remove();resolve(value)}
      node.oncancel=e=>{e.preventDefault();if(optional&&!group.disabled)done(null)}
      if(optional)byId('cancel').onclick=()=>done(null)
      for(const id of Object.keys(buttons))byId(id).onclick=()=>done(id)
      if(byId('logout'))byId('logout').onclick=async()=>{
        group.disabled=true
        try{await CloudPFM.signOut();lock()}
        catch(e){error.textContent=e.message;group.disabled=false}
      }
      form.onsubmit=async event=>{
        event.preventDefault()
        if(group.disabled)return
        group.disabled=true
        const primary=byId('submit')
        primary.textContent=pause
        error.textContent=''
        try{
          const result=await run(id=>byId(id)?.value)
          if(node.isConnected)done(result)
        }catch(e){
          error.textContent=e.message||invalid
          if(node.querySelector('.vault-code')){
            primary.type='button'
            primary.onclick=()=>lock(false)
            byId('cancel')?.remove()
            form.onsubmit=e=>{e.preventDefault();lock(false)}
            node.oncancel=e=>e.preventDefault()
            submit=retry
            error.textContent+=' '+tr('Giữ cả thông tin cũ và mới đến khi xác nhận mở khóa thành công.','Keep both sets of credentials until you confirm you can unlock.')
          }
          primary.textContent=submit
          group.disabled=false
          node.querySelector('input')?.focus()
        }
      }
      node.showModal()
    })
  }

  function password(get){
    const value=get('new')
    if(value!==get('repeat'))throw Error(tr('Hai mật khẩu chưa khớp.','Passwords do not match.'))
    if([...value.trim()].length<7||[...value].length>1024)
      throw Error(tr('Dùng từ 7 đến 1.024 ký tự.','Use 7 to 1,024 characters.'))
    return value
  }
  async function showCode(result,save,optional,enrolling=false){
    return panel({title:tr('Lưu mã khôi phục Finora','Save your Finora recovery code'),optional,step:2,enrolling,
      html:`<p>${tr('Mã chỉ hiện một lần. Hãy ghi lại và cất riêng với mật khẩu. Bạn cần mã này để đặt lại mật khẩu Finora.','This code appears only once. Save it separately from your password. You’ll need it to reset your Finora password.')}</p>
      <div class="vault-copy-group"><div class="vault-code" dir="ltr">${escape(result.recovery)}</div>
        ${action('copy',tr('Sao chép mã','Copy code'))} ${action('download',tr('Tải mã xuống','Download code'))}
        <small id="vault-copy-status" role="status"></small></div>
      <p class="vault-notice">${tr('Nếu mất cả mật khẩu và mã này, bạn sẽ không thể mở lại dữ liệu bằng Google.','If you lose both your password and this code, Google sign-in cannot restore access.')}</p>
      ${check(tr('Tôi đã lưu mã khôi phục.','I saved my recovery code.'))}`,
      submit:tr('Xác nhận và lưu mật khẩu','Confirm and save password'),
      run:async()=>{await save(result.box);return result.box}})
  }
  const setup=tr('Tạo mật khẩu Finora','Create a Finora password')
  async function enroll(id,info,save,optional=false){
    const result=await panel({title:setup,step:1,enrolling:true,optional,html:`${info}${passwordFields()}${optional?'':exit}`,
      submit:tr('Tiếp tục để nhận mã khôi phục','Continue to recovery code'),
      run:get=>vault.create(id,password(get))})
    if(result)return showCode(result,save,optional,true)
  }

  async function unlock(id,header,label,verify,save,changing=false){
    let recover=false,failures=0
    for(;;){
      const reset=changing||recover
      const result=await panel({title:recover?tr('Đặt lại mật khẩu Finora','Reset Finora password'):changing?change:tr('Mở dữ liệu Finora','Unlock Finora data'),
        optional:changing,step:reset?1:null,
        html:`<p class="vault-identity">${escape(label)}</p>
          ${reset?'':`<p>${tr('Bạn đã đăng nhập Google. Nhập mật khẩu riêng của Finora để xem dữ liệu đã mã hóa.','You’re signed in with Google. Enter your separate Finora password to open your encrypted data.')}</p>`}
          ${recover?`<p>${tr('Nhập mã bạn đã lưu khi tạo hoặc đổi mật khẩu Finora gần nhất.','Enter the code you saved when you last set your Finora password.')}</p>`:''}
          ${field('secret',recover?recovery:changing?tr('Mật khẩu Finora hiện tại','Current Finora password'):pass)}
          ${reset?`<small>${tr('Sau khi xác nhận, mã khôi phục mới sẽ thay mã cũ. Các tệp sao lưu vẫn dùng mật khẩu riêng ban đầu.','Once confirmed, the new recovery code replaces the old one. Existing backup files keep their original passwords.')}</small>${passwordFields()}`:''}
          ${!changing?exit:''}`,
        submit:reset?tr('Tạo mã khôi phục mới','Generate new recovery code'):enter,
        buttons:{toggle:recover?tr('Dùng mật khẩu Finora','Use Finora password'):tr('Quên mật khẩu? Dùng mã khôi phục','Forgot password? Use recovery code')},
        run:async get=>{
          const next=reset&&password(get)
          let box
          try{box=await vault.unlock(id,header,recover?get('secret').trim():get('secret'),recover)}
          catch{
            // A local delay limits rapid retries in the UI. Offline password
            // guessing is resisted by the KDF, not this timer.
            failures++
            if(failures>=3)await new Promise(resolve=>setTimeout(resolve,Math.min(30000,1000*2**(failures-3))))
            throw Error(recover?tr('Hãy kiểm tra lại mã khôi phục Finora gần nhất.','Check your latest Finora recovery code.'):tr('Hãy kiểm tra lại mật khẩu Finora.','Check your Finora password.'))
          }
          await verify(box)
          return reset?box.rewrap(next):box
        }})
      if(result==='toggle'){recover=!recover;continue}
      if(!reset||!result)return result
      return showCode(result,save,changing)
    }
  }

  async function access(session,changing=false){
    const id=session.userId, label=session.email
    const remote=CloudPFM.forUser(id)
    const row=await remote.inspect()
    const header=row.data?.vault
    if(header)vault.validate(header)
    if(changing&&JSON.stringify(vault.validate(header))!==JSON.stringify(vault.box(id).envelope))return lock()
    let marker
    try{marker=lockMarker()}catch{}
    let original=row.data
    const verify=async box=>{original=await remote.decrypt(row,box)}
    const save=async box=>{
      await remote.upload(original||{version:1,demo:false,goals:{},snapshots:[]},row.revision,box)
      if(header)channel?.postMessage('lock')
    }
    let box
    if(!changing&&header&&marker!==undefined){
      try{
        const cached=JSON.parse(sessionStorage.getItem(sessionSlot))
        if(cached?.marker===marker){
          const resumed=await vault.resumeSession(id,header,session.unlockKey,cached.packet)
          await verify(resumed)
          box=resumed
        }
      }catch{}
      if(!box)forgetSession()
    }
    box??=header?await unlock(id,header,label,verify,save,changing):
      await enroll(id,`<p class="vault-identity">${icon('check',16)} ${escape(label)}</p>
        <p>${tr('Google xác nhận tài khoản của bạn. Hãy tạo mật khẩu riêng để mã hóa và mở dữ liệu Finora. Không nhập mật khẩu Google.','Google verifies your account. Create a separate password to encrypt and open your Finora profile. Do not enter your Google password.')}</p>`,save)
    if(!box)return null
    if(changing)return lock()
    if(closing||discarded)return null
    try{
      const packet=await vault.wrapForSession(box,session.unlockKey)
      if(marker!==lockMarker())return lock(false)
      if(!closing&&!discarded)sessionStorage.setItem(sessionSlot,JSON.stringify({marker,packet}))
    }catch{}
    if(closing||discarded)return null
    vault.activate(box)
    active=id
    return id
  }

  async function legacyKey(id,header){
    return panel({title:tr('Mở hồ sơ thiết bị cũ','Unlock old device profile'),optional:true,
      html:field('secret',pass),submit:enter,
      run:get=>vault.unlock(id,header,get('secret'))})
  }
  function stop(session,error){
    if(error.relock)forgetSession()
    LocalPFM.clear?.(); vault.lock()
    return panel({title:tr('Đã dừng mở hồ sơ','Profile access stopped'),
      html:`<p>${escape(migrationError(error))}</p>${session?exit:''}`,submit:retry,run:()=>lock(false)})
  }

  const backupId='finora:portable-backup'
  const backupTitle=tr('Sao lưu dữ liệu','Back up data')
  const purpose=box=>'backup:'+JSON.stringify(box.envelope)
  async function backup(data,download,name){
    await panel({title:backupTitle,optional:true,submit:tr('Tải tệp .finora','Download .finora file'),
      html:`<p>${tr('Tệp .finora chứa tất cả các tháng và mục tiêu đã lưu. Hãy đặt mật khẩu riêng và lưu lại để mở tệp sau này. Nếu quên, bạn không thể dùng mã khôi phục Finora để mở tệp.','The .finora file includes all saved months and goals. Set a separate password and keep it to open this file later. Your Finora recovery code cannot unlock the file.')}</p>${passwordFields(filePass)}`,
      run:async get=>{
        const {box}=await vault.create(backupId,password(get))
        const body=await box.seal(StoragePFM.validate(data),purpose(box))
        const content=JSON.stringify({vault:box.envelope,body})
        download(content,name+'.finora','application/octet-stream')
      }})
  }
  async function restore(content){
    let file
    try{
      file=JSON.parse(content)
      vault.validate(file.vault)
      if(!file.body)throw Error()
    }catch{throw Error(tr('Tệp sao lưu .finora không hợp lệ.','Invalid .finora backup file.'))}
    return panel({title:tr('Mở tệp sao lưu','Open backup file'),optional:true,
      html:`<p>${tr('Nhập mật khẩu bạn đã đặt khi tải tệp này xuống.','Enter the password you chose when you downloaded this file.')}</p>`+field('secret',filePass),submit:enter,
      run:async get=>{
        try{
          const box=await vault.unlock(backupId,file.vault,get('secret'))
          return StoragePFM.validate(await box.open(file.body,purpose(box)))
        }catch{throw Error(tr('Không mở được tệp. Hãy kiểm tra mật khẩu tệp sao lưu hoặc thử bản sao khác.','Could not open the file. Check the backup file password or try another copy.'))}
      }})
  }
  async function plain(run){
    return panel({title:tr('Tệp này không được mã hóa','This file is unencrypted'),optional:true,
      html:`<p>${tr('Ai có tệp cũng có thể đọc toàn bộ số liệu, kể cả khi chế độ ẩn đang bật.','Anyone with this file can read all amounts, even in privacy mode.')}</p>`,
      submit:tr('Vẫn xuất tệp','Export anyway'),run})
  }

  async function open(session){
    if(!session)forgetSession()
    const id=session?await access(session):null
    return {id,record:await LocalPFM.open(id)}
  }

  function controls(){
    const strip=document.querySelector('#account-strip')
    const button=document.createElement('button')
    button.className='vault-lock'
    button.id='vault-lock'
    button.innerHTML=icon('lock',15)+tr('Khóa ngay','Lock now')
    button.onclick=()=>lock()
    strip.append(button)
  }
  globalThis.VaultUI=Object.freeze({open,stop,legacyKey,controls,backup,restore,plain,lock,
    change:session=>access(session,true),changeTitle:change,backupTitle,setup,
    protected:()=>!!active})
})()
