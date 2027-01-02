// Account controls only. No background merge or persistent client database.
(() => {
  const {language,t}=FinoraLocale
  const tr=(vi,en)=>language==='en'?en:vi
  const {escape,icon}=PFM
  globalThis.createSyncUI=({session,popup,dialog,failure,importProfile,blocked})=>{
    const strip=document.querySelector('#account-strip')
    const find=id=>popup.querySelector('#'+id)
    let demoMode=false, busy=false, checking=false
    const guestLabel=tr('Lưu tạm tối đa 24 giờ · Giữ tab mở','Temporary storage up to 24h · Keep this tab open')
    const action=session?tr('Tải lại','Reload'):tr('Đăng nhập để lưu lâu dài','Sign in to keep data')
    function status(){
      if(!navigator.onLine)return tr('Mất mạng · chưa thể lưu','Offline · saving unavailable')
      if(demoMode)return tr('Dữ liệu mẫu','Sample data')
      return session?tr('Đã mã hóa trên trình duyệt','Encrypted in browser'):guestLabel
    }
    function changed(){
      strip.querySelector('#cloud-state').textContent=status()
    }
    function demo(active){
      demoMode=active
      const button=strip.querySelector('.manual-sync')
      button.dataset.action=active?'start':'synchronize'
      button.textContent=active?t('Thoát chế độ mẫu'):action
      changed()
    }
    async function login(){
      if(!await CloudPFM.configured())return failure(t('Máy chủ chưa bật đăng nhập Google.'))
      await CloudPFM.signIn()
    }
    async function manual(){
      if(blocked()||busy)return
      if(session)return location.reload()
      busy=true
      try{await login()}finally{busy=false}
    }
    async function menu(afterLogin=false){
      if(demoMode)return dialog(t('Chế độ mẫu'),'<button class="btn" data-action="start">'+t('Thoát chế độ mẫu')+'</button>')
      if(blocked()||busy)return
      if(!session){
        dialog(tr('Phiên khách','Guest session'),`<p>${tr('Dữ liệu được mã hóa trước khi lưu tạm trên máy chủ tối đa 24 giờ. Đóng tab có thể làm mất khóa. Đăng nhập trong tab này để lưu lâu dài.','Data is encrypted before temporary storage on the server for up to 24 hours. Closing this tab can lose the key. Sign in here to keep your data.')}</p>
          <button class="btn primary" id="connect">${t('Tiếp tục với Google')}</button>`)
        find('connect').onclick=()=>manual().catch(e=>failure(e.message))
        return
      }
      let guest,error
      try{guest=await LocalPFM.guest()}catch(e){error=e}
      const hasGuest=guest?.data&&(guest.data.snapshots.length||Object.keys(guest.data.goals).length)
      if(afterLogin&&!hasGuest&&!error)return
      if(afterLogin&&popup.open)return
      dialog(tr('Tài khoản','Account'),`<p>${escape(session.email)}</p>
        ${error?'<p>'+escape(error.message)+'</p>':''}
        ${hasGuest?`<p>${tr('Phiên khách có','Guest session contains')} ${t('{0} tháng, {1} mục tiêu',guest.data.snapshots.length,Object.keys(guest.data.goals).length)}. ${tr('Xem trước khi chuyển. Sau khi lưu thành công, phiên khách sẽ kết thúc.','Review before transferring. Saving ends this guest session.')}</p>
          <button class="btn primary" id="move-guest">${t('Chuyển dữ liệu khách vào tài khoản')}</button>`:''}
        <div class="popup-foot"><button class="btn" id="disconnect">${t('Đăng xuất')}</button></div>`)
      if(hasGuest)find('move-guest').onclick=()=>importProfile(guest.data,tr('Phiên khách','Guest session'),guest)
      find('disconnect').onclick=async()=>{
        try{await CloudPFM.signOut();VaultUI.lock()}
        catch(e){failure(e.message)}
      }
    }
    async function check(){
      if(!session||checking)return
      checking=true
      try{
        const current=await CloudPFM.session()
        if(current?.userId!==session.userId||current.unlockKey!==session.unlockKey)VaultUI.lock(false)
      }
      catch{changed()}
      finally{checking=false}
    }
    function start(){
      strip.innerHTML=`<button class="identity" data-action="sync"><span class="avatar">${icon('lock',16)}</span><span><strong>${session?escape(session.email):tr('Đang dùng thử','Trying Finora')}</strong><small id="cloud-state" aria-live="polite"></small></span></button>
        <button class="manual-sync" data-action="synchronize">${action}</button>`
      changed()
      window.addEventListener('online',changed)
      window.addEventListener('offline',changed)
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
      if(session)setInterval(check,60000)
      const url=new URL(location.href)
      const callback=url.searchParams.get('connect')
      if(callback){
        for(const key of ['connect','error','error_description'])url.searchParams.delete(key)
        history.replaceState(history.state,'',url.href)
        if(callback==='failed')return failure(t('Không đăng nhập được Google. Vui lòng thử lại.'))
      }
      if(session)menu(true).catch(e=>failure(e.message))
    }
    return {manual,menu,start,demo,changed,status,busy:()=>busy}
  }
})()
