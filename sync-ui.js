(() => {
  'use strict'
  const {t,locale} = globalThis.FinoraLocale ?? require('./locale.js')
  const {escape}=PFM
  const cloud=CloudPFM
  const local=LocalPFM
  const button=(id,label)=>`<button class="btn" id="${id}">${label}</button>`
  const summary=data=>t("{0} tháng, {1} mục tiêu", data.snapshots.length, Object.keys(data.goals).length)
  function describe(data,{kind,key}){
    if(kind==='goal') return data.goals[key]?.toLocaleString(locale) ?? t("Không có")
    const month=data.snapshots.find(m=>m.month===key)
    return month?month.items.map(i=>escape(i.name)+' '+escape(i.variant||'')+' · '+i.value.toLocaleString(locale)+' ₫').join('<br>')||t("Tháng trống"):t("Không có")
  }
  globalThis.createSyncUI=({session:identity,unavailable,popup,dialog,download,failure,blocked,update})=>{
    const find=id=>popup.querySelector('#'+id)
    let demoMode=false
    let message=identity?t("Chưa đồng bộ"):t("Chỉ lưu trên máy"),busy=false,pending=false,detail=''

    function status(text){
      message=text
      document.querySelector('#cloud-state').textContent=text
    }
    function preview({local,cloud,merged,conflicts,transfer=false}){
      return new Promise(resolve=>{
        dialog(transfer?t("Chuyển hồ sơ khách"):t("Xem trước hợp nhất"),`${transfer?`<p>${t("Chuyển dữ liệu và lịch sử của khách vào tài khoản")} `+escape(identity.email)+`${t(". Sau khi chuyển, hồ sơ khách sẽ trống. Finora sẽ đồng bộ sau khi lưu.")}</p>`:''}<p>${t("{0} có {1}. {2} có {3}. Dự kiến giữ {4} nếu ưu tiên {5} khi trùng kỳ.", transfer?t("Hồ sơ khách"):t("Trên máy"), summary(local), transfer?t("Hồ sơ tài khoản trên máy"):t("Tài khoản"), summary(cloud), summary(merged), transfer?t("bản khách"):t("bản trên máy"))}</p>
          ${conflicts.map((c,i)=>`<fieldset><legend>${c.kind==='month'?t("Tháng"):t("Mục tiêu")} ${escape(c.key)}</legend>
          <p>${transfer?t("Khách"):t("Trên máy")}<br>${describe(local,c)}</p><p>${transfer?t("Tài khoản trên máy"):t("Đám mây")}<br>${describe(cloud,c)}</p>
          <select aria-label="${t("Giữ bản cho {0}", escape(c.key))}" id="choice${i}"><option value="">${t("Chọn bản giữ lại")}</option><option value="local">${transfer?t("Khách"):t("Trên máy")}</option><option value="cloud">${transfer?t("Tài khoản trên máy"):t("Đám mây")}</option></select></fieldset>`).join('')}
          <div class="popup-foot">${button('apply',transfer?t("Xác nhận chuyển"):t("Xác nhận hợp nhất"))}</div>`)
        popup.addEventListener('close',()=>resolve(null),{once:true})
        find('apply').onclick=()=>{
          const result=structuredClone(merged)
          for(const [i,c] of conflicts.entries()){
            const choice=find('choice'+i).value
            if(!choice)return failure(t("Hãy chọn bản giữ lại cho từng kỳ."))
            const source=choice==='cloud'?cloud:local
            if(c.kind==='month'){
              result.snapshots=result.snapshots.filter(m=>m.month!==c.key).concat(source.snapshots.filter(m=>m.month===c.key))
            }else if(Object.hasOwn(source.goals,c.key))result.goals[c.key]=source.goals[c.key]
            else delete result.goals[c.key]
          }
          resolve(result)
          popup.close()
        }
      })
    }
    const channel=local.canSync&&globalThis.BroadcastChannel?new BroadcastChannel('finora-session'):null
    function reset(){
      document.body.replaceChildren()
      location.reload()
    }
    if(channel)channel.onmessage=reset
    async function refresh(){
      if(document.hidden)return
      try{
        const current=await cloud.session()
        if(current?.userId!==identity?.userId)return reset()
      }catch{if(identity)status(t("Không kết nối · Chờ đồng bộ"));return}
      run()
    }
    function demo(active){
      demoMode=active
      const button=document.querySelector('.manual-sync')
      if(!button.dataset.original)button.dataset.original=button.innerHTML
      button.innerHTML=active?t("Thoát chế độ mẫu"):button.dataset.original
      button.dataset.action=active?'start':'synchronize'
      status(active?t("Dữ liệu mẫu · Không đồng bộ"):identity?t("Chưa đồng bộ"):t("Chỉ lưu trên máy"))
      if(!active)run()
    }

    async function transfer(guest){
      if(busy||blocked())return
      busy=true
      try{
        const current=await local.read()
        const incoming=guest.data
        const mine=current.data||{version:1,demo:false,goals:{},snapshots:[]}
        const {merged,conflicts}=SyncPFM.merge({goals:{},snapshots:[]},incoming,mine)
        const selected=await preview({local:incoming,cloud:mine,merged,conflicts,transfer:true})
        if(!selected)return
        if((await cloud.session())?.userId!==identity.userId)return reset()
        const clean=StoragePFM.validate(selected)
        const revision=await local.moveGuest(clean,current.revision,guest.revision)
        update({data:clean,revision})
        channel?.postMessage('transfer')
        status(t("Đã chuyển vào tài khoản · Chờ đồng bộ"))
      }catch(e){return failure(e.message)}
      finally{busy=false}
      await run(identity.userId)
    }
    async function manual(){
      if(!identity){
        if(!local.canSync||blocked()||!navigator.onLine)return menu()
        const button=document.querySelector('.manual-sync')
        button.disabled=true
        try{
          if(!await cloud.configured())return menu()
          await cloud.signIn()
        }finally{button.disabled=false}
        return
      }
      if(busy)return failure(t("Đang đồng bộ…"))
      await run(identity.userId)
    }
    async function run(account){
      const manual=!!account
      if(blocked()||!local.canSync)return
      if(busy){pending=true;return}
      busy=true
      try{
        const linked=(await local.meta()).userId
        if(!manual&&!linked)return
        if(!navigator.onLine)return status(t("Ngoại tuyến · Chờ đồng bộ"))
        const session=await cloud.session()
        if(!session||session.userId!==identity?.userId)return reset()
        if(session.userId!==(account||linked))throw new Error(t("Tài khoản đã thay đổi. Hãy xác nhận lại tài khoản đồng bộ."))
        status(t("Đang đồng bộ…"))
        const result=await SyncPFM.run({userId:session.userId,remote:cloud.forUser(session.userId),
          resolve:options=>{
            if(!manual||document.querySelector('dialog[open]'))throw new Error(t("Chọn Đồng bộ ngay để xem và hợp nhất dữ liệu."))
            return preview(options)
          }})
        if(result.data)update(result)
        detail=''
        status(t("Đã đồng bộ lúc")+" "+new Date().toLocaleTimeString(locale))
      }catch(e){
        detail=e.message
        status(t("Chưa đồng bộ · Xem chi tiết"))
        try{
          const record=await local.read()
          if(record.data)update(record)
        }catch{}
        if(manual)failure(detail)
      }finally{
        busy=false
        if(pending){pending=false;run()}
      }
    }
    function login(){
      dialog(t("Bật đồng bộ"),`<p>${t("Đăng nhập Google để đồng bộ hồ sơ tài khoản. Nếu có dữ liệu khách, bạn có thể chuyển vào tài khoản hoặc giữ riêng trên máy.")}</p>
        <div class="popup-foot"><button class="btn primary" id="connect">${t("Tiếp tục với Google")}</button></div>`)
      find('connect').onclick=async event=>{
        const button=event.currentTarget
        button.disabled=true
        try{await cloud.signIn()}
        catch(e){button.disabled=false;failure(e.message)}
      }
    }
    async function menu(afterLogin=false){
      try{
        if(demoMode)return dialog(t("Chế độ mẫu"),`<p>${t("Bản mẫu lưu riêng trên máy. Hãy thoát chế độ mẫu để quản lý tài khoản hoặc vào Dữ liệu để chuyển bản mẫu thành hồ sơ cá nhân.")}</p><button class="btn primary" data-action="start">${t("Thoát chế độ mẫu")}</button>`)
        if(!local.canSync)return dialog(t("Đồng bộ thiết bị"),
          `<p>${t("Hãy mở Finora trên web để đồng bộ. Xuất JSON từ bản này rồi nhập vào bản web để chuyển dữ liệu.")}</p>`)
        if(blocked())return failure(t("Cần khôi phục dữ liệu trên máy trước."))
        if(busy)return failure(t("Đang đồng bộ. Vui lòng đợi."))
        if(!navigator.onLine)return failure(t("Cần kết nối mạng để quản lý đồng bộ."))
        dialog(t("Đồng bộ thiết bị"),`<p id="checking">${t("Đang kiểm tra tài khoản…")}</p>`)
        const marker=find('checking')
        const configured=await cloud.configured()
        if(!marker.isConnected||!popup.open)return
        if(!configured)return dialog(t("Đồng bộ thiết bị"),`<p>${t("Máy chủ chưa bật đăng nhập Google. Bạn có thể chuyển dữ liệu bằng bản sao JSON.")}</p>`)
        const session=await cloud.session()
        const meta=await local.meta()
        let guest=null
        let guestError=false
        if(session)try{guest=await local.guest()}catch{guestError=true}
        const hasGuest=guest&&(guest.data.snapshots.length||Object.keys(guest.data.goals).length)
        if(!marker.isConnected||!popup.open)return
        if(session?.userId!==identity?.userId)return reset()
        if(!session)return login()
        const mismatch=meta.userId&&meta.userId!==session.userId
        if(afterLogin&&!hasGuest&&!guestError&&!mismatch){
          popup.close()
          return run(session.userId)
        }
        const backup=!mismatch&&meta.backup
        const info=mismatch?t("Hồ sơ trên máy đã liên kết với tài khoản khác. Hãy đăng xuất và chọn đúng tài khoản."):
          meta.userId?detail||message:t("Bạn đang dùng hồ sơ riêng của tài khoản trên thiết bị này. Chọn Đồng bộ ngay để kết nối với máy chủ.")
        dialog(t("Đồng bộ thiết bị"),`<p>${t("Đã đăng nhập ·")} <strong>${escape(session.email)}</strong></p><p>${escape(info)}</p>
          <p>${t("Đăng xuất sẽ ẩn hồ sơ tài khoản. Hãy đồng bộ trước để lưu các thay đổi lên máy chủ.")}</p>
          ${guestError?`<p>${t("Không đọc được hồ sơ khách. Đăng xuất để tải bản gốc trong mục Dữ liệu.")}</p>`:''}
          ${hasGuest?`<p>${t("Hồ sơ khách có")} `+summary(guest.data)+`${t(". Nếu giữ riêng, dữ liệu này vẫn hiện khi đăng xuất. Bản nháp chưa lưu ở lại hồ sơ khách.")}</p>`+button('move-guest',t("Chuyển dữ liệu khách vào tài khoản")):''}
          ${backup?button('previous',t("Tải bản trên máy trước khi hợp nhất"))+button('previous-cloud',t("Tải bản đám mây trước khi hợp nhất")):''}
          <div class="popup-foot">${button('disconnect',t("Đăng xuất"))}${mismatch?'':button('retry',hasGuest?t("Giữ riêng và đồng bộ tài khoản"):t("Đồng bộ ngay"))}</div>`)
        if(hasGuest)find('move-guest').onclick=()=>transfer(guest)
        if(backup){
          const exportCopy=data=>download(StoragePFM.toJSON(data),'Finora-backup.json','application/json')
          find('previous').onclick=()=>exportCopy(backup.local)
          find('previous-cloud').onclick=()=>exportCopy(backup.cloud)
        }
        if(!mismatch)find('retry').onclick=()=>{popup.close();run(session.userId)}
        find('disconnect').onclick=async()=>{
          popup.close()
          try{await cloud.signOut();detail=''}catch(e){return failure(e.message)}
          channel?.postMessage('logout')
          reset()
        }
      }catch(e){failure(e.message)}
    }
    function start(){
      const strip=document.querySelector('#account-strip')
      strip.innerHTML=`<button class="identity" data-action="sync"><span class="avatar">${identity?escape(identity.email[0].toUpperCase()):PFM.icon('lock',16)}</span><span><strong>${identity?escape(identity.email):unavailable?t("Chưa xác minh phiên"):t("Chưa đăng nhập")}</strong><small id="cloud-state" aria-live="polite">${escape(message)}</small></span></button>
      <button class="manual-sync" data-action="synchronize"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M21 10a9 9 0 0 0-15-5L3 8m0-6v6h6M3 14a9 9 0 0 0 15 5l3-3m0 6v-6h-6"/></svg>${identity?t("Đồng bộ ngay"):local.canSync?t("Đăng nhập để đồng bộ"):t("Cách đồng bộ")}</button>`
      if(!local.canSync)return status(t("Lưu trên thiết bị này"))
      window.addEventListener('online',refresh)
      window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
      document.addEventListener('visibilitychange',refresh)
      const callback=new URL(location.href)
      const connect=callback.searchParams.get('connect')
      if(connect==='google'||connect==='failed'){
        let requested=false
        try{
          const age=Date.now()-Number(sessionStorage.getItem('finora.connectAt'))
          sessionStorage.removeItem('finora.connectAt')
          requested=age>=0&&age<15*60*1000
        }catch{}
        callback.searchParams.delete('connect')
        callback.searchParams.delete('error')
        callback.searchParams.delete('error_description')
        history.replaceState(history.state,'',callback.href)
        if(connect==='failed')return failure(t("Không đăng nhập được Google. Vui lòng thử lại."))
        channel?.postMessage('login')
        return menu(requested)
      }
      run()
    }
    return {manual,menu,start,demo,busy:()=>busy,status:()=>message,changed:()=>setTimeout(()=>run(),0)}
  }
})()

