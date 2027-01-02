(async () => {
  'use strict'
  const {t,locale,language,historyLabel} = FinoraLocale
  const {icon,escape,monthText,now} = PFM
  const {action}=Views
  const db=StoragePFM
  const $=selector=>document.querySelector(selector)
  const popup=$('#popup')
  NumericInput.bind(popup)
  NumericInput.bindMoney(popup)
  const blank=()=>({version:1,demo:false,snapshots:[],goals:{}})
  const latest=data=>data.snapshots.at(-1)?.month || now
  const pageKey=()=>Object.hasOwn(Views.pages,location.hash.slice(1))?location.hash.slice(1):'overview'
  const tr=(vi,en)=>language==='en'?en:vi
  let session=null,data,loadError,version=null,profileId,saving=false
  try {
    if(location.protocol==='file:')throw Error(tr('Hãy mở Finora trên máy chủ để sử dụng.','Open Finora on the server to continue.'))
    session=await CloudPFM.session()
    const {id,record}=await VaultUI.open(session)
    profileId=id
    data=record.data
    version=record.revision
  }catch(error){return VaultUI.stop(session,error)}
  addEventListener('beforeunload',event=>{
    if(saving||document.querySelector('.ed-modal[open]')||popup.open&&popup.querySelector('#amount')){
      event.preventDefault()
      event.returnValue=true
    }
  })
  data ??= blank()
  const profileScope=profileId?'account:'+profileId:'guest'
  const guideKey='finora.guide.'+profileScope
  let guide=true
  try{guide=localStorage.getItem(guideKey)!=='done'}catch{}
  const state={page:pageKey(),month:latest(data),count:12,metric:'net',filter:'',hidden:false,
    allocationCount:12,byValue:false,goalYear:latest(data).slice(0,4)}
  let timer
  function toast(msg){
    const box=$('#toast')
    box.textContent=msg
    box.classList.add('show')
    clearTimeout(timer)
    timer=setTimeout(()=>{
      box.classList.remove('show')
      box.querySelector('button')?.remove()
    },5500)
  }
  function render(){
    const snapshot=data.snapshots.find(s=>s.month===state.month)
    const ctx={...state,snapshot,data,guest:!session&&!loadError}
    const expanded=$('.report-details')?.open
    $('#main').dataset.page=state.page
    $('#top').innerHTML=Views.header(ctx)
    $('#main').innerHTML=(loadError?`<p class="warning">${t("{0} Dữ liệu chưa bị ghi đè.", escape(loadError))} <button class="link" data-action="recover">${t("Tải bản gốc")}</button></p>`:'')+
      Views.heading(ctx)+Views[state.page](ctx)
    if(expanded&&$('.report-details'))$('.report-details').open=true
    if(guide&&!data.demo&&snapshot&&data.snapshots.length===1&&state.page==='overview'){
      const year=state.month.slice(0,4)
      const tips=document.createElement('section')
      tips.className='next-steps'
      tips.innerHTML=`<strong>${session?t("Đã lưu tháng đầu tiên"):tr('Đã lưu tạm tháng đầu tiên','First month saved temporarily')}</strong>
        ${session?'':`<button class="link" data-action="sync">${tr('Đăng nhập để giữ dữ liệu vừa nhập','Sign in to keep the data you entered')}</button>`}
        ${data.goals[year]?'':`<button class="link" data-action="goal">${t("Đặt mục tiêu năm")} `+year+'</button>'}
        <button class="link" data-action="backup">${VaultUI.backupTitle}</button>
        ${action('dismissGuide',t("Ẩn gợi ý"),'x')}`
      $('#main .statement').after(tips)
    }
    // Label stacked cells on narrow screens using the same text as the desktop header.
    const table=$('#main table')
    if(state.page==='assets'&&table&&table.tBodies[0].rows.length>=5){
      const input=document.createElement('input')
      input.type='search'
      input.id='asset-search'
      input.placeholder=t("Tìm theo tên khoản")
      input.setAttribute('aria-label',input.placeholder)
      const normalize=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')
      const noResults=document.createElement('p')
      noResults.className='empty'
      noResults.hidden=true
      noResults.textContent=t("Không tìm thấy khoản phù hợp.")
      table.parentElement.after(noResults)
      input.oninput=()=>{
        const query=normalize(input.value.trim())
        let count=0
        for(const row of table.tBodies[0].rows){
          row.hidden=!normalize(row.dataset.name).includes(query)
          if(!row.hidden)count++
        }
        noResults.hidden=count!==0
        $('#asset-count').textContent=t("{0} khoản",count)
      }
      table.parentElement.before(input)
    }
    if(table){
      const labels=Array.from(table.tHead.rows[0].cells,cell=>cell.textContent)
      for(const row of table.tBodies[0].rows){
        for(const cell of row.cells) cell.dataset.label=labels[cell.cellIndex]
      }
    }
    $('#footer').innerHTML=`<div class="wrap footer-bar">
      <div class="footer-brand">${Overview.homeLink()}<small>v1.3</small></div>
      <button data-action="about">${icon("info",18)}${t("Giới thiệu & liên lạc")}</button>
      <button data-action="data">${icon("settings",18)}${tr('Cài đặt','Settings')}</button>
    </div>`
  }
  function navigate(page,filter=''){
    state.page=page
    state.filter=filter
    if(location.hash!=='#'+page) history.pushState(null,'','#'+page)
    render()
    window.scrollTo(0,0)
  }
  window.addEventListener('hashchange',()=>navigate(pageKey()))
  function failure(message){
    const el=$('.ed-modal[open] .ed-error') || $('#popup[open] .error')
    if(el) el.textContent=message
    else toast(message)
  }
  async function save(next,month,message,goHome=false,recover=false,label,claim){
    if(saving)return false
    if(!navigator.onLine&&!next.demo){failure(tr('Chưa lưu được. Hãy giữ trang mở, kết nối lại rồi thử lưu.','Changes were not saved. Keep this page open, reconnect and try again.'));return false}
    saving=true
    const activeDialog=document.querySelector('.ed-modal[open],#popup[open]')
    const saveStatus=activeDialog?document.createElement('div'):$('#save-status')
    if(activeDialog){
      saveStatus.className='saving-note'
      saveStatus.setAttribute('role','status')
      activeDialog.append(saveStatus)
    }
    saveStatus.textContent=tr('Đang lưu…','Saving…')
    const wasDemo=data.demo
    const receipt={}
    try{
      if(loadError&&!recover) throw new Error(loadError)
      if(sync.busy())throw new Error(t("Đang đồng bộ. Hãy lưu lại sau giây lát."))
      const clean=db.validate(next)
      if(clean.demo)await LocalPFM.demo(clean)
      else if(claim)version=await LocalPFM.moveGuest(clean,version,claim.revision)
      else version=await LocalPFM.save(clean,version,label,receipt)
      data=clean
      loadError=null
    }catch(error){
      if(error.relock)sync.expired()
      else failure(tr('Chưa xác nhận lưu thành công. ','Save could not be confirmed. ')+error.message)
      return false
    }finally{saving=false;saveStatus.textContent='';if(activeDialog)saveStatus.remove()}
    state.month=month
    state.filter=''
    if(popup.open) popup.close()
    if(goHome) navigate('overview')
    else render()
    if(!data.demo)sync.saved()
    toast(claim?tr('Đã chuyển và lưu dữ liệu vào tài khoản.','Data transferred and saved to your account.'):
      !session&&!data.demo?tr('Đã lưu tạm','Saved temporarily')+' · '+monthText(month):message)
    if(!data.demo){
      if(wasDemo)sync.demo(false)
      else sync.changed()
      if(receipt.id&&label?.startsWith('Trước khi xóa')){
        const undo=document.createElement('button')
        undo.textContent=t("Hoàn tác")
        undo.dataset.action='undo'
        undo.dataset.key=receipt.id
        $('#toast').append(undo)
      }
    }
    return true
  }
  function dialog(title,body){
    popup.setAttribute('aria-labelledby','dialog-title')
    popup.innerHTML=`<div class="popup-head"><h2 id="dialog-title">${title}</h2>${action('close',t("Đóng"),'x')}</div>
      ${body}<div role="alert" class="error"></div>`
    if(!popup.open) popup.showModal()
  }
  function confirmAction(title,body,label,onConfirm,danger=false){
    dialog(title,`<p>${body}</p><div class="popup-foot"><button class="btn" data-action="close">${t("Hủy")}</button>
      <button class="btn ${danger?'danger':'primary'}" id="confirm">${label}</button></div>`)
    $('#confirm').onclick=onConfirm
  }
  function edit(month,focusItem){
    const draftScope=data.demo?'demo:'+profileScope:profileScope
    openEditor({data,month,focusItem,draftScope,revision:version,onStart:start,onSave:snapshot=>{
      const snapshots=data.snapshots.filter(s=>s.month!==snapshot.month).concat(snapshot)
      const label=language==='en'?monthText(snapshot.month):monthText(snapshot.month).toLowerCase()
      return save({...data,snapshots},snapshot.month,t("Đã lưu")+" "+label+(data.demo?" "+t("vào dữ liệu mẫu"):''))
    }})
  }
  function selectMonth(year){
    const buttons=Array.from({length:12},(_,i)=>{
      const key=year+'-'+String(i+1).padStart(2,'0')
      const label=language==='en'?monthText(key).split(' ')[0]:'Tháng '+(i+1)
      return `<button class="btn ${key===state.month?'selected':''}" data-action="select" data-key="${key}">${label}
        ${data.snapshots.some(s=>s.month===key)?'<i></i>':''}</button>`
    })
    dialog(t("Chọn tháng"),`<div class="year">${action('priorYear',t("Năm trước"),'chevron-left',`data-key="${year}"`)}
      <input id="year" type="number" min="1900" max="9999" value="${year}" aria-label="${t("Năm")}">
      ${action('nextYear',t("Năm sau"),'chevron-right',`data-key="${year}"`)}</div>
      <div class="months">${buttons.join('')}</div><div class="month-foot"><span><i></i>${t("Đã cập nhật")}</span>
      <button class="link" data-action="select" data-key="${now}">${t("Tháng hiện tại")}</button></div>`)
    $('#year').onchange=e=>{
      const value=e.target.value
      if(/^\d{4}$/.test(value)&&+value>=1900) selectMonth(value)
      else e.target.value=year
    }
  }
  function goal(year){
    dialog((t("Mục tiêu năm")+" ")+year,`<form id="goal-form">
      <p>${t("Nhập giá trị tài sản ròng bạn muốn đạt được vào cuối năm {0}.{1}", year, data.demo?(" "+t("Bạn đang dùng dữ liệu mẫu.")):'')}</p>
      <label for="amount">${t("Giá trị mục tiêu (₫)")}</label>
      <input id="amount" inputmode="numeric" autocomplete="off" placeholder="${t("Ví dụ 2.000.000.000")}" required value="${NumericInput.display(data.goals[year]??'')}">
      <div class="popup-foot"><button type="button" class="btn" data-action="close">${t("Hủy")}</button><button class="btn primary">${t("{0} Lưu mục tiêu", icon('check',18))}</button></div></form>`)
    const input=$('#amount')
    input.select()
    $('#goal-form').onsubmit=async e=>{
      e.preventDefault()
      if(NumericInput.isComposing(input))return
      const value=NumericInput.amount(input.value)
      if(!Number.isSafeInteger(value)||value<=0) return failure(t("Hãy nhập số tiền nguyên dương hợp lệ."))
      const form=e.currentTarget
      form.inert=true
      try{await save({...data,goals:{...data.goals,[year]:value}},state.month,t("Đã lưu mục tiêu năm")+" "+year)}
      finally{form.inert=false}
    }
  }
  function display(next){
    data=next
    if(popup.open)popup.close()
    state.month=latest(data)
    state.goalYear=state.month.slice(0,4)
    state.filter=''
    navigate('overview')
  }

  async function showDemo(next){
    if(loadError||sync.busy())return failure(loadError||t("Hãy đợi đồng bộ hoàn tất."))
    const sample=await LocalPFM.demo(next)
    display(sample)
    sync.demo(true)
  }

  async function start(){
    const record=await LocalPFM.read()
    version=record.revision
    display(record.data||blank())
    sync.demo(false)
  }

  function importProfile(next,name,claim){
    showImport({next,name,data:data.demo?(LocalPFM.read().data||blank()):data,session,loadError,dialog,save:(...args)=>save(...args,claim),showDemo,failure,latest,confirmAction})
  }

  async function versions(){
    const list=await LocalPFM.history()
    dialog(tr('Khôi phục phiên bản trước','Restore an earlier version'),`<p>${tr("Chọn một phiên bản trên máy chủ để xem trước khi khôi phục.","Select a server version to review before restoring.")}</p>
      ${list.map((item,i)=>`<button class="option" data-version="${i}"><span class="tile">${icon('history',17)}</span>
        <span><strong>${escape(item.label||String(item.id))}</strong><small>${new Date(item.time).toLocaleString(locale)}</small></span></button>`).join('')||t("Chưa có bản sao. Khi bạn thay đổi dữ liệu, bản cũ sẽ xuất hiện ở đây.")}`)
    for(const btn of popup.querySelectorAll('[data-version]')){
      btn.onclick=()=>review(list[btn.dataset.version]).catch(e=>failure(e.message))
    }
  }

  async function review(entry){
    if(!entry)return failure(t("Không còn bản sao để hoàn tác."))
    const prior=await LocalPFM.restore(entry.id)
    const missing=prior.snapshots.filter(s=>!data.snapshots.some(item=>item.month===s.month))
    const goals=Object.keys(prior.goals).filter(year=>!Object.hasOwn(data.goals,year))
    const restore=(next,label)=>save(next,latest(next),label,true,false,'Trước khi khôi phục')
    const removedMonth=prior.snapshots.find(s=>entry.label==='Trước khi xóa tháng '+s.month)
    const removedYear=Object.keys(prior.goals).find(y=>entry.label==='Trước khi xóa mục tiêu '+y)
    const single=removedMonth&&missing.includes(removedMonth)||removedYear&&goals.includes(removedYear)
    dialog(t("Khôi phục dữ liệu"),`<p>${escape(historyLabel(entry.label))} · ${new Date(entry.time).toLocaleString(locale)}<br>${t("{0} tháng · {1} mục tiêu.", prior.snapshots.length, Object.keys(prior.goals).length)}</p>
      ${session?`<p>${tr("Thay đổi sẽ lưu vào tài khoản.","Changes will be saved to your account.")}</p>`:''}
      <button id="download-version" class="btn">${t("Tải bản JSON")}</button>
      ${single?`<button id="recover-one" class="btn primary">${t("Khôi phục")} `+(removedMonth?monthText(removedMonth.month):(t("mục tiêu")+" ")+removedYear)+'</button>':''}
      ${!single&&(missing.length||goals.length)?`<p>${t("Có thể thêm lại {0} tháng và {1} mục tiêu còn thiếu mà vẫn giữ các kỳ hiện có.", missing.length, goals.length)}</p><button id="recover-missing" class="btn primary">${t("Chỉ thêm phần còn thiếu")}</button>`:''}
      <div class="popup-foot"><button class="btn" data-action="close">${t("Hủy")}</button><button class="btn danger" id="restore-all">${t("Khôi phục toàn bộ")}</button></div>`)
    $('#download-version').onclick=()=>download(db.toJSON(prior),'Finora-'+entry.time+'.json','application/json')
    if(single)$('#recover-one').onclick=()=>{
      const next=removedMonth?{...data,snapshots:[...data.snapshots,removedMonth]}:
        {...data,goals:{...data.goals,[removedYear]:prior.goals[removedYear]}}
      next.snapshots=[...next.snapshots].sort((a,b)=>a.month.localeCompare(b.month))
      restore(next,t("Đã khôi phục mục đã xóa"))
    }
    if($('#recover-missing'))$('#recover-missing').onclick=()=>{
      const next={...data,snapshots:[...data.snapshots,...missing].sort((a,b)=>a.month.localeCompare(b.month)),goals:{...prior.goals,...data.goals}}
      restore(next,t("Đã thêm các kỳ còn thiếu"))
    }
    $('#restore-all').onclick=()=>confirmAction(t("Khôi phục toàn bộ?"),
      t("Hồ sơ hiện tại sẽ được thay bằng bản đã chọn. Finora lưu bản hiện tại trong lịch sử trước khi thay thế."),
      t("Khôi phục"),()=>restore(prior,tr('Đã khôi phục dữ liệu','Data restored')),true)
  }
  function download(text,name,mime){
    if(/\.(csv|json)$/i.test(name))return VaultUI.plain(()=>saveFile(text,name,mime))
    saveFile(text,name,mime)
  }
  function saveFile(text,name,mime){
    const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  function revealReport(selector){
    const report=$('.report-details')
    if(report)report.open=true
    $(selector)?.scrollIntoView({block:'start'})
  }
  function dataMenu(){
    dialog(tr('Cài đặt','Settings'),Views.dataSettings({
      demo:data.demo,account:!!session,status:sync.status(),backupTitle:VaultUI.backupTitle,
      hidden:state.hidden,passwordTitle:profileId&&VaultUI.changeTitle
    }))
    bindFile($('#file'))
    // Probe metadata only. Keep the import entry if storage discovery is unavailable.
    const legacy=popup.querySelector('[data-action=legacy]')
    if(legacy)try{
      if(!localStorage.getItem(db.key)&&indexedDB.databases){
        indexedDB.databases().then(dbs=>{
          if(!dbs.some(item=>item.name==='finora'))legacy.hidden=true
        }).catch(()=>{})
      }
    }catch{}
  }
  function pickImport(){
    const input=document.createElement('input')
    input.type='file'
    input.accept='.finora,.json,.csv,application/json,text/csv'
    input.hidden=true
    document.body.append(input)
    bindFile(input,true)
    input.oncancel=()=>input.remove()
    input.click()
  }
  function bindFile(input,direct=false){
    input.onchange=async event=>{
      const input=event.target,file=input.files[0]
      if(!file) return
      try{
        if(file.size>32*1024*1024)throw new Error(t("Tệp vượt quá 32 MB."))
        if(!/\.(json|csv|finora)$/i.test(file.name))throw new Error(t("Chỉ hỗ trợ tệp .finora, JSON hoặc CSV."))
        const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
        const next=/\.finora$/i.test(file.name)?await VaultUI.restore(content):/\.csv$/i.test(file.name)?db.fromCSV(content):db.fromJSON(content)
        input.value=''
        if(!next||!input.isConnected||(!direct&&!popup.open))return
        importProfile(next,file.name)
      }catch(error){
        input.value=''
        failure(error instanceof TypeError?t("Không đọc được tệp. Hãy dùng mã hóa UTF-8."):error.message)
      }finally{if(direct)input.remove()}
    }
  }
  function showGroup(key,count=state.count){
    const category=PFM.categories[key]
    dialog(`<span class="cat"><span class="tile" style="color:${category.color};background:${category.color}18">${icon(category.icon)}</span>${category.label}</span>`,
      Charts.categoryTrend({...state,data},key,count))
    $('#group-range').onchange=event=>{
      showGroup(key,+event.target.value)
      $('#group-range').focus({preventScroll:true})
    }
  }
  function updateAllocation(){
    const selectedMonth=$('.stack-column[aria-pressed="true"]')?.dataset.month
    $('.monthly').outerHTML=Charts.monthly({...state,data,selectedMonth})
  }
  function inspectColumn(event){
    const column=event.target.closest('.stack-column')
    if(!column || column.getAttribute('aria-pressed')==='true')return
    const section=column.closest('.monthly')
    section.querySelector('.stack-column[aria-pressed="true"]').setAttribute('aria-pressed','false')
    column.setAttribute('aria-pressed','true')
    for(const panel of section.querySelectorAll('[data-breakdown]'))panel.hidden=panel.dataset.breakdown!==column.dataset.month
  }
  for(const type of ['pointerover','focusin','click'])$('#main').addEventListener(type,inspectColumn)
  const handlers={
    dismissGuide:()=>{
      guide=false
      try{localStorage.setItem(guideKey,'done')}catch{}
      render()
    },
    lockNow:()=>VaultUI.lock(),
    guide:()=>dialog(tr('Hướng dẫn sử dụng','Getting started'),`<ol>
      <li><strong>${tr('Nhập dữ liệu tháng đầu tiên','Enter your first month')}</strong><p>${tr('Chọn tháng muốn ghi nhận, rồi nhập tài sản theo nhóm như tiền mặt, tiền gửi và cổ phiếu. Nhập số tiền còn phải trả vào nhóm Nợ phải trả dưới dạng số dương. Finora tự lấy tổng tài sản trừ tổng nợ để tính tài sản ròng. Kiểm tra số dư rồi lưu.','Choose the month you want to record, then enter assets by category, such as cash, deposits, and stocks. Enter outstanding balances under Liabilities as positive amounts. Finora subtracts total liabilities from total assets to calculate net worth. Review the balances and save.')}</p></li>
      <li><strong>${tr('Cập nhật mỗi tháng','Update each month')}</strong><p>${tr('Chọn tháng mới. Nếu dùng số liệu từ tháng trước làm điểm bắt đầu, kiểm tra lại các khoản đã sao chép, sửa số dư thay đổi và thêm hoặc bỏ khoản nếu cần. Mở Lịch sử để xem lại các tháng đã lưu.','Select the new month. If you start from a previous month, review the copied entries, update balances that changed, and add or remove entries as needed. Open History to revisit saved months.')}</p></li>
      <li><strong>${tr('Theo dõi tài sản và mục tiêu','Track assets and goals')}</strong><p>${tr('Vào Tổng quan để xem tài sản ròng, xu hướng và tỷ trọng từng nhóm tài sản. Vào Mục tiêu để đặt mức tài sản ròng muốn đạt vào cuối năm và theo dõi tiến độ.','Open Overview to see your net worth, trends, and allocation by asset category. Open Goals to set a year-end net worth target and track your progress.')}</p></li>
      <li><strong>${tr('Lưu dữ liệu dùng thử vào tài khoản','Keep your trial data')}</strong><p>${tr('Giữ tab mở khi dùng thử. Để lưu lâu dài, đăng nhập Google và xác nhận chuyển dữ liệu dùng thử vào tài khoản. Hãy giữ mật khẩu Finora và lưu mã khôi phục ở nơi an toàn để dùng khi quên mật khẩu.','Keep this tab open during your trial. To keep your data, sign in with Google and confirm the transfer to your account. Keep your Finora password and store the recovery code somewhere safe in case you forget your password.')}</p></li>
      <li><strong>${tr('Sao lưu và nhập dữ liệu','Back up and import data')}</strong><p>${tr('Trong Cài đặt, chọn Sao lưu dữ liệu để tải tệp .finora có mật khẩu riêng. Khi cần nhập lại, chọn Nhập từ tệp và dùng mật khẩu đã đặt cho tệp đó. Bạn cũng có thể xuất CSV hoặc JSON, nhưng các tệp này không có mật khẩu.','In Settings, select Back up data to download a .finora file with its own password. To import it later, select Import from file and use the password you set for that file. You can also export CSV or JSON files, which have no password.')}</p></li>
    </ol>`),
    synchronize:()=>sync.manual(),sync:()=>sync.menu(),close:()=>popup.close(),
    about:()=>dialog(t("Giới thiệu Finora"),`
      <p>${t("Finora giúp bạn theo dõi tài sản và nợ bằng VND, so sánh tài sản ròng theo tháng và đặt mục tiêu cuối năm.")}</p>
      <h3>${t("Liên lạc")}</h3>
      <p>${t("Mọi thắc mắc hoặc góp ý, xin liên lạc qua email")} <a class="link" href="mailto:finora@gmail.com">finora@gmail.com</a>.</p>`),
    explain:()=>dialog(t("Phân bổ tài sản"),`<p>${t("Tỷ trọng từng nhóm bằng giá trị của nhóm chia cho tổng tài sản. Khoản cho vay được tính vào tài sản. Nợ phải trả chỉ được trừ khi tính tài sản ròng.")}</p>`),
    edit:key=>edit(key||state.month), start, data:dataMenu,pickImport,
    editItem:key=>edit(state.month,key),
    jump:key=>{
      state.month=Model.shiftMonth(state.month,Number(key))
      state.filter=''
      render()
    },
    monthly:()=>revealReport('.monthly'),
    details:()=>revealReport('.table-panel'),
    duration:key=>{
      state.count=Number(key)
      render()
      document.querySelector('.period [aria-pressed="true"]')?.focus({preventScroll:true})
    },
    language:()=>FinoraLocale.switchLanguage(),
    sample:()=>showDemo(),versions,personal:()=>importProfile(data,t("Bản mẫu đang xem")),
    undo:async id=>review((await LocalPFM.history()).find(entry=>entry.id===id)),
    month:()=>selectMonth(+state.month.slice(0,4)),
    priorYear:y=>selectMonth(Math.max(1900,y-1)),nextYear:y=>selectMonth(Math.min(9999,+y+1)),
    select:key=>{popup.close();state.month=key;state.filter='';if(state.page==='history')navigate('overview');else render()},
    open:key=>{state.month=key;navigate('overview')},
    category:key=>{if(popup.open)popup.close();navigate('assets',key)},
    groupChart:key=>showGroup(key),
    units:key=>{
      state.byValue=key==='value'
      updateAllocation()
      $('.switch [aria-pressed="true"]').focus({preventScroll:true})
    },
    goal:key=>goal(key||state.month.slice(0,4)),
    changeYear:key=>{
      state.goalYear=String(Number(state.goalYear)+Number(key))
      render()
      document.querySelector('.annual [data-key="'+key+'"]:enabled')?.focus({preventScroll:true})
    },
    goalYear:key=>{state.goalYear=key;render();$('.goal-year-button[aria-pressed="true"]')?.focus({preventScroll:true})},
    delete:key=>confirmAction(t("Xóa bản cập nhật?"),t("Toàn bộ khoản đã lưu trong {0} sẽ bị xóa. Các tháng khác được giữ nguyên.", monthText(key)),t("Xóa tháng"),()=>{
      const next={...data,snapshots:data.snapshots.filter(s=>s.month!==key)}
      save(next,state.month===key?latest(next):state.month,t("Đã xóa bản cập nhật"),false,false,'Trước khi xóa tháng '+key)
    },true),
    deleteGoal:y=>confirmAction(t("Xóa mục tiêu?"),t("Xóa mục tiêu năm {0}? Các bản cập nhật tài sản được giữ nguyên.", y),t("Xóa mục tiêu"),()=>{
      const goals={...data.goals}
      delete goals[y]
      save({...data,goals},state.month,t("Đã xóa mục tiêu"),false,false,'Trước khi xóa mục tiêu '+y)
    },true),
    backup:()=>VaultUI.backup(data,download,'Finora-'+now),
    password:()=>sync.busy()?failure(t("Đang đồng bộ…")):VaultUI.change(session),
    legacy:async()=>{
      const options=await LegacyPFM.list(session?.userId)
      dialog(tr('Dữ liệu cũ','Legacy data'),`<p>${options.length?tr('Xem lại trước khi nhập. Dữ liệu gốc vẫn ở thiết bị.','Review before importing. Originals stay on this device.'):tr('Không tìm thấy hồ sơ cũ.','No old profiles found.')}</p>`+
        options.map((item,i)=>`<button class="btn" data-legacy="${i}">${escape(item.label)}</button>`).join(''))
      for(const btn of popup.querySelectorAll('[data-legacy]'))btn.onclick=async()=>{
        try{
          const item=options[btn.dataset.legacy]
          const next=await item.read()
          if(next)importProfile(next,item.label)
        }catch(error){failure(error.message)}
      }
    },
    json:()=>download(db.toJSON(data),'Finora-'+now+'.json','application/json'),
    csv:()=>download(db.toCSV(data),'Finora-'+now+'.csv','text/csv'),
    import:()=>$('#file').click(),
    recover:async()=>{try{download(await LocalPFM.recover()??'','Finora-recovery.json','application/json')}catch(e){failure(e.message)}}
  }
  function updatePlanStatus(event){
    const point=event.target.closest('[data-plan-summary]')
    if(!point)return
    const status=point.closest('.trend')?.querySelector('[data-plan-status]')
    if(status)status.textContent=point.dataset.planSummary
  }
  for(const event of ['pointerover','focusin','click'])document.addEventListener(event,updatePlanStatus)

  document.addEventListener('click',event=>{
    if(event.target.closest('nav a[aria-current]') && state.filter){
      state.filter=''
      render()
    }
    const btn=event.target.closest('[data-action]')
    if(btn){
      if(saving)return
      try{Promise.resolve(handlers[btn.dataset.action](btn.dataset.key)).catch(e=>failure(e.message))}
      catch(error){failure(error.message)}
    }
    if(event.target===popup && !popup.matches(':hover')) popup.close()
  })
  $('#main').addEventListener('change',({target})=>{
    if(target.id==='allocation-range'){
      state.allocationCount=+target.value
      updateAllocation()
      return $('#allocation-range').focus({preventScroll:true})
    }
    if(target.id==='range') state.count=+target.value
    else if(target.id==='metric') state.metric=target.value
    else if(target.id==='filter') state.filter=target.value
    else return
    render()
  })
  popup.addEventListener('cancel',event=>{if(saving)event.preventDefault()})
  const sync=createSyncUI({session,popup,dialog,failure,importProfile,blocked:()=>saving||data.demo})
  render()
  sync.start()
  if(profileId)VaultUI.controls()
  const entry=new URL(location.href)
  if(entry.searchParams.get('demo')==='1'){
    entry.searchParams.delete('demo')
    history.replaceState(history.state,'',entry)
    if(!popup.open)await showDemo()
  }
})()
