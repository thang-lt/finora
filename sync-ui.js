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
    let lastSaved=''
    function saved(){
      lastSaved=new Date().toLocaleTimeString(language==='en'?'en-US':'vi-VN',{hour:'2-digit',minute:'2-digit'})
    }
    function expired(){
      try{sessionStorage.setItem('finora.session-ended','1')}catch{}
      VaultUI.lock(false)
    }
    function status(){
      if(!navigator.onLine&&!demoMode)return tr('Mất mạng · chưa thể lưu','Offline · saving unavailable')
      if(demoMode)return tr('Dữ liệu mẫu · Thay đổi chỉ ở bản mẫu','Sample data · Changes stay in the sample')
      if(session)return lastSaved?tr('Đã lưu lúc ','Saved at ')+lastSaved:tr('Đã mã hóa trên trình duyệt','Encrypted in browser')
      const remaining=LocalPFM.meta().expiresAt-Date.now()
      if(remaining<=0)return tr('Đã hết hạn · Hãy sao lưu dữ liệu đang mở','Trial expired · Back up your open data')
      if(remaining<=3600000)return tr('Sắp hết hạn · Còn ','Trial ends in ')+Math.ceil(remaining/60000)+tr(' phút',' min')
      return guestLabel
    }
    function changed(){
      strip.querySelector('#cloud-state').textContent=status()
      strip.querySelector('.identity strong').textContent=demoMode?tr('Đang xem mẫu','Preview'):session?.email||tr('Đang dùng thử','Trying Finora')
    }
    function demo(active){
      demoMode=active
      const button=strip.querySelector('.manual-sync')
      button.dataset.action=active?'start':'synchronize'
      button.textContent=active?t('Thoát chế độ mẫu'):action
      changed()
    }
    async function login(){
      if(LocalPFM.meta().expiresAt<=Date.now()){
        dialog(tr('Đã hết hạn dùng thử','Trial expired'),`<p>${tr('Hãy tải bản sao lưu trước khi rời trang. Sau khi đăng nhập, bạn có thể nhập lại tệp này.','Download a backup before leaving. You can import it after signing in.')}</p>
          <button class="btn primary" data-action="backup">${VaultUI.backupTitle}</button>
          <button class="btn" id="continue-login">${tr('Đã sao lưu, tiếp tục đăng nhập','I have a backup, continue signing in')}</button>`)
        find('continue-login').onclick=()=>connect().catch(e=>failure(e.message))
        return
      }
      await connect()
    }
    async function connect(){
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
        dialog(tr('Chế độ dùng thử','Trial mode'),`<p>${tr('Dữ liệu được mã hóa trước khi lưu tạm trên máy chủ tối đa 24 giờ. Đóng tab có thể làm mất khóa. Đăng nhập trong tab này để lưu lâu dài.','Data is encrypted before temporary storage on the server for up to 24 hours. Closing this tab can lose the key. Sign in here to keep your data.')}</p>
          <p>${tr('Tài khoản mới có 3 bước. Đăng nhập Google, tạo mật khẩu Finora rồi lưu mã khôi phục. Sau đó, xác nhận chuyển dữ liệu dùng thử.','New accounts take three steps. Sign in with Google, create a Finora password and save your recovery code. Then confirm your trial data transfer.')}</p>
          <button class="btn primary" id="connect">${t('Tiếp tục với Google')}</button>`)
        find('connect').onclick=()=>manual().catch(e=>failure(e.message))
        return
      }
      let guest,error
      try{guest=await LocalPFM.guest()}catch(e){error=e}
      const hasGuest=guest?.data&&(guest.data.snapshots.length||Object.keys(guest.data.goals).length)
      if(afterLogin&&!hasGuest&&!error)return
      if(afterLogin&&(popup.open||demoMode))return
      dialog(tr('Tài khoản','Account'),`<p>${escape(session.email)}</p>
        ${error?'<p>'+escape(error.message)+'</p>':''}
        ${hasGuest?`<p>${tr('Dữ liệu dùng thử gồm','Trial data contains')} ${t('{0} tháng, {1} mục tiêu',guest.data.snapshots.length,Object.keys(guest.data.goals).length)}. ${tr('Xem trước khi chuyển. Sau khi lưu thành công, phiên khách sẽ kết thúc.','Review before transferring. Saving ends this guest session.')}</p>
          <button class="btn primary" id="move-guest">${t('Chuyển dữ liệu khách vào tài khoản')}</button>`:''}
        <div class="popup-foot"><button class="btn" id="disconnect">${t('Đăng xuất')}</button></div>`)
      if(hasGuest)find('move-guest').onclick=()=>importProfile(guest.data,tr('Chế độ dùng thử','Trial mode'),guest)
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
        if(current?.userId!==session.userId||current.unlockKey!==session.unlockKey)expired()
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
      else setInterval(changed,30000)
      try{
        if(sessionStorage.getItem('finora.session-ended')){
          sessionStorage.removeItem('finora.session-ended')
          failure(tr('Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại để tiếp tục.','Your session changed. Sign in again to continue.'))
        }
      }catch{}
      const url=new URL(location.href)
      const callback=url.searchParams.get('connect')
      if(callback){
        for(const key of ['connect','error','error_description'])url.searchParams.delete(key)
        history.replaceState(history.state,'',url.href)
        if(callback==='failed')return failure(t('Không đăng nhập được Google. Vui lòng thử lại.'))
      }
      if(session)menu(true).catch(e=>failure(e.message))
    }
    return {manual,menu,start,demo,changed,status,saved,expired,busy:()=>busy}
  }
})()
