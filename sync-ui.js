(() => {
  'use strict'
  const {escape}=PFM
  const cloud=CloudPFM
  const local=LocalPFM
  const button=(id,label)=>`<button class="btn" id="${id}">${label}</button>`
  const summary=data=>`${data.snapshots.length} tháng, ${Object.keys(data.goals).length} mục tiêu`
  function describe(data,{kind,key}){
    if(kind==='goal') return data.goals[key]?.toLocaleString('vi-VN') ?? 'Không có'
    const month=data.snapshots.find(m=>m.month===key)
    return month?month.items.map(i=>escape(i.name)+' '+escape(i.variant||'')+' · '+i.value.toLocaleString('vi-VN')+' ₫').join('<br>')||'Tháng trống':'Không có'
  }
  globalThis.createSyncUI=({session:identity,unavailable,popup,dialog,download,failure,blocked,update})=>{
    const find=id=>popup.querySelector('#'+id)
    let message=identity?'Chưa đồng bộ':'Chỉ lưu trên máy',busy=false,pending=false,detail=''

    function status(text){
      message=text
      document.querySelector('#cloud-state').textContent=text
      const el=document.querySelector('#sync-status')
      if(el)el.textContent=text
    }
    function preview({local,cloud,merged,conflicts}){
      return new Promise(resolve=>{
        dialog('Xem trước hợp nhất',`<p>Trên máy có ${summary(local)}. Tài khoản có ${summary(cloud)}. Dự kiến giữ ${summary(merged)} nếu ưu tiên bản trên máy khi trùng kỳ.</p>
          ${conflicts.map((c,i)=>`<fieldset><legend>${c.kind==='month'?'Tháng':'Mục tiêu'} ${escape(c.key)}</legend>
          <p>Trên máy<br>${describe(local,c)}</p><p>Đám mây<br>${describe(cloud,c)}</p>
          <select aria-label="Giữ bản cho ${escape(c.key)}" id="choice${i}"><option value="">Chọn bản giữ lại</option><option value="local">Trên máy</option><option value="cloud">Đám mây</option></select></fieldset>`).join('')}
          <div class="popup-foot">${button('apply','Xác nhận hợp nhất')}</div>`)
        popup.addEventListener('close',()=>resolve(null),{once:true})
        find('apply').onclick=()=>{
          const result=structuredClone(merged)
          for(const [i,c] of conflicts.entries()){
            const choice=find('choice'+i).value
            if(!choice)return failure('Hãy chọn bản giữ lại cho từng kỳ.')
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
      }catch{if(identity)status('Không kết nối · Chờ đồng bộ');return}
      run()
    }
    async function manual(){
      if(!identity||!(await local.meta()).userId)return menu()
      if(busy)return failure('Đang đồng bộ…')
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
        if(!navigator.onLine)return status('Ngoại tuyến · Chờ đồng bộ')
        const session=await cloud.session()
        if(!session||session.userId!==identity?.userId)return reset()
        if(session.userId!==(account||linked))throw new Error('Tài khoản đã thay đổi. Hãy xác nhận lại tài khoản đồng bộ.')
        status('Đang đồng bộ…')
        const result=await SyncPFM.run({userId:session.userId,remote:cloud.forUser(session.userId),
          resolve:options=>{
            if(!manual||document.querySelector('dialog[open]'))throw new Error('Chọn Đồng bộ ngay để xem và hợp nhất dữ liệu.')
            return preview(options)
          }})
        if(result.data)update(result)
        detail=''
        status('Đã đồng bộ lúc '+new Date().toLocaleTimeString('vi-VN'))
      }catch(e){
        detail=e.message
        status('Chưa đồng bộ · Xem chi tiết')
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
      dialog('Bật đồng bộ',`<p>Đăng nhập Google để kết nối các thiết bị. Bạn sẽ xác nhận tài khoản trước lần đồng bộ đầu tiên. Finora bỏ qua dữ liệu mẫu.</p>
        <div class="popup-foot"><button class="btn primary" id="connect">Tiếp tục với Google</button></div>`)
      find('connect').onclick=async event=>{
        const button=event.currentTarget
        button.disabled=true
        try{await cloud.signIn()}
        catch(e){button.disabled=false;failure(e.message)}
      }
    }
    async function menu(){
      try{
        if(!local.canSync)return dialog('Đồng bộ thiết bị',
          '<p>Hãy mở Finora trên web để đồng bộ. Xuất JSON từ bản này rồi nhập vào bản web để chuyển dữ liệu.</p>')
        if(blocked())return failure('Cần khôi phục dữ liệu trên máy trước.')
        if(busy)return failure('Đang đồng bộ. Vui lòng đợi.')
        if(!navigator.onLine)return failure('Cần kết nối mạng để quản lý đồng bộ.')
        dialog('Đồng bộ thiết bị','<p id="checking">Đang kiểm tra tài khoản…</p>')
        const marker=find('checking')
        const configured=await cloud.configured()
        if(!marker.isConnected||!popup.open)return
        if(!configured)return dialog('Đồng bộ thiết bị','<p>Máy chủ chưa bật đăng nhập Google. Bạn có thể chuyển dữ liệu bằng bản sao JSON.</p>')
        const session=await cloud.session()
        const meta=await local.meta()
        if(!marker.isConnected||!popup.open)return
        if(session?.userId!==identity?.userId)return reset()
        if(!session)return login()
        const mismatch=meta.userId&&meta.userId!==session.userId
        const backup=!mismatch&&meta.backup
        const info=mismatch?'Hồ sơ trên máy đã liên kết với tài khoản khác. Hãy đăng xuất và chọn đúng tài khoản.':
          meta.userId?detail||message:'Bấm Đồng bộ ngay để liên kết hồ sơ trên máy với tài khoản này và đồng bộ dữ liệu cá nhân qua máy chủ Finora.'
        dialog('Đồng bộ thiết bị',`<p>Đã đăng nhập · <strong>${escape(session.email)}</strong></p><p>${escape(info)}</p>
          <p>Đăng xuất sẽ ẩn hồ sơ đã liên kết. Hãy đồng bộ trước để lưu các thay đổi lên máy chủ.</p>
          ${backup?button('previous','Tải bản trên máy trước khi hợp nhất')+button('previous-cloud','Tải bản đám mây trước khi hợp nhất'):''}
          <div class="popup-foot">${button('disconnect','Đăng xuất')}${mismatch?'':button('retry','Đồng bộ ngay')}</div>`)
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
      strip.innerHTML=`<button class="identity" data-action="sync"><span class="avatar">${identity?escape(identity.email[0].toUpperCase()):PFM.icon('lock',16)}</span><span><strong>${identity?escape(identity.email):unavailable?'Chưa xác minh phiên':'Chưa đăng nhập'}</strong><small id="cloud-state" aria-live="polite">${escape(message)}</small></span></button>
      <div class="cloud-actions">${!identity&&local.canSync?'<button class="account-login" data-action="sync">Đăng nhập</button>':''}
      <button class="manual-sync" data-action="synchronize"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M21 10a9 9 0 0 0-15-5L3 8m0-6v6h6M3 14a9 9 0 0 0 15 5l3-3m0 6v-6h-6"/></svg>${identity?'Đồng bộ ngay':'Bật đồng bộ'}</button></div>`
      if(!local.canSync)return status('Lưu trên thiết bị này')
      window.addEventListener('online',refresh)
      window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
      document.addEventListener('visibilitychange',refresh)
      const callback=new URL(location.href)
      const connect=callback.searchParams.get('connect')
      if(connect==='google'||connect==='failed'){
        callback.searchParams.delete('connect')
        callback.searchParams.delete('error')
        callback.searchParams.delete('error_description')
        history.replaceState(history.state,'',callback.href)
        if(connect==='failed')return failure('Không đăng nhập được Google. Vui lòng thử lại.')
        channel?.postMessage('login')
        return menu()
      }
      run()
    }
    return {manual,menu,start,status:()=>message,changed:()=>setTimeout(()=>run(),0)}
  }
})()

