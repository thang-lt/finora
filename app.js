(async () => {
  'use strict'
  const {icon,escape,monthText,now} = PFM
  const {action}=Views
  const db=StoragePFM
  const $=selector=>document.querySelector(selector)
  const popup=$('#popup')
  NumericInput.bind(popup)
  const blank=()=>({version:1,demo:false,snapshots:[],goals:{}})
  const latest=data=>data.snapshots.at(-1)?.month || now
  const pageKey=()=>Object.hasOwn(Views.pages,location.hash.slice(1))?location.hash.slice(1):'overview'
  let session=null, unavailable=false
  if(LocalPFM.canSync){
    try{session=await CloudPFM.session()}catch{unavailable=true}
  }
  let data,loadError,version=null
  try {
    const record=await LocalPFM.open(session?.userId)
    data=record.data
    version=record.revision
  } catch(error){loadError=error.message}
  data ??= blank()
  const state={page:pageKey(),month:latest(data),count:12,metric:'net',filter:'',hidden:false,
    allocationCount:12,byValue:false}
  let timer
  function toast(msg){
    const box=$('#toast')
    box.textContent=msg
    box.classList.add('show')
    clearTimeout(timer)
    timer=setTimeout(()=>box.classList.remove('show'),3300)
  }
  function render(){
    const snapshot=data.snapshots.find(s=>s.month===state.month)
    const ctx={...state,snapshot,data}
    $('#main').dataset.page=state.page
    $('#top').innerHTML=Views.header(ctx)
    $('#main').innerHTML=(loadError?`<p class="warning">${escape(loadError)} Dữ liệu chưa bị ghi đè. <button class="link" data-action="recover">Tải bản gốc</button></p>`:'')+
      Views.heading(ctx)+Views[state.page](ctx)
    // Label stacked cells on narrow screens using the same text as the desktop header.
    const table=$('#main table')
    if(table){
      const labels=Array.from(table.tHead.rows[0].cells,cell=>cell.textContent)
      for(const row of table.tBodies[0].rows){
        for(const cell of row.cells) cell.dataset.label=labels[cell.cellIndex]
      }
    }
    $('#footer').innerHTML=`<span>${icon('lock',15)} <button class="link" data-action="sync" id="sync-status">${escape(sync.status())}</button></span>
      ${data.demo?'<button class="link" data-action="start">Bắt đầu với dữ liệu cá nhân</button>':'<button class="link" data-action="data">Sao lưu dữ liệu</button>'}`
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
  async function save(next,month,message,goHome=false,recover=false){
    try{
      if(loadError&&!recover) throw new Error(loadError)
      if(session&&next.demo)throw new Error('Hãy đăng xuất để xem dữ liệu mẫu.')
      const clean=db.validate(next)
      version=await LocalPFM.save(clean,version)
      data=clean
      loadError=null
    }catch(error){failure(error.message);return false}
    state.month=month
    state.filter=''
    if(popup.open) popup.close()
    if(goHome) navigate('overview')
    else render()
    toast(message)
    sync.changed()
    return true
  }
  function dialog(title,body){
    popup.setAttribute('aria-labelledby','dialog-title')
    popup.innerHTML=`<div class="popup-head"><h2 id="dialog-title">${title}</h2>${action('close','Đóng','x')}</div>
      ${body}<div role="alert" class="error"></div>`
    if(!popup.open) popup.showModal()
  }
  function confirmAction(title,body,label,onConfirm,danger=false){
    dialog(title,`<p>${body}</p><div class="popup-foot"><button class="btn" data-action="close">Hủy</button>
      <button class="btn ${danger?'danger':'primary'}" id="confirm">${label}</button></div>`)
    $('#confirm').onclick=onConfirm
  }
  function edit(month,focusItem){
    openEditor({data,month,focusItem,onStart:start,onSave:snapshot=>{
      const snapshots=data.snapshots.filter(s=>s.month!==snapshot.month).concat(snapshot)
      return save({...data,snapshots},snapshot.month,'Đã lưu '+monthText(snapshot.month).toLowerCase()+(data.demo?' vào dữ liệu mẫu':''))
    }})
  }
  function selectMonth(year){
    const buttons=Array.from({length:12},(_,i)=>{
      const key=year+'-'+String(i+1).padStart(2,'0')
      return `<button class="btn ${key===state.month?'selected':''}" data-action="select" data-key="${key}">Tháng ${i+1}
        ${data.snapshots.some(s=>s.month===key)?'<i></i>':''}</button>`
    })
    dialog('Chọn tháng',`<div class="year">${action('priorYear','Năm trước','chevron-left',`data-key="${year}"`)}
      <input id="year" type="number" min="1900" max="9999" value="${year}" aria-label="Năm">
      ${action('nextYear','Năm sau','chevron-right',`data-key="${year}"`)}</div>
      <div class="months">${buttons.join('')}</div><div class="month-foot"><span><i></i>Đã cập nhật</span>
      <button class="link" data-action="select" data-key="${now}">Tháng hiện tại</button></div>`)
    $('#year').onchange=e=>{
      const value=e.target.value
      if(/^\d{4}$/.test(value)&&+value>=1900) selectMonth(value)
      else e.target.value=year
    }
  }
  function goal(year){
    dialog('Mục tiêu năm '+year,`<form id="goal-form">
      <p>Nhập giá trị tài sản ròng bạn muốn đạt được vào cuối năm ${year}.${data.demo?' Bạn đang dùng dữ liệu mẫu.':''}</p>
      <label for="amount">Giá trị mục tiêu (₫)</label>
      <input id="amount" inputmode="numeric" autocomplete="off" placeholder="Ví dụ 2.000.000.000" required value="${data.goals[year]??''}">
      <div class="popup-foot"><button type="button" class="btn" data-action="close">Hủy</button><button class="btn primary">${icon('check',18)} Lưu mục tiêu</button></div></form>`)
    const input=$('#amount')
    input.select()
    $('#goal-form').onsubmit=e=>{
      e.preventDefault()
      if(NumericInput.isComposing(input))return
      const value=NumericInput.amount(input.value)
      if(!Number.isSafeInteger(value)||value<=0) return failure('Hãy nhập số tiền nguyên dương hợp lệ.')
      save({...data,goals:{...data.goals,[year]:value}},state.month,'Đã lưu mục tiêu năm '+year)
    }
  }
  function start(){
    confirmAction('Bắt đầu với dữ liệu cá nhân',
      'Toàn bộ tháng và mục tiêu mẫu, kể cả các thay đổi bạn đã lưu trong bản mẫu, sẽ được xóa. Bạn có thể xuất bản sao trước trong mục Dữ liệu.',
      'Bắt đầu',async()=>{if(await save(blank(),now,'Đã tạo hồ sơ trống',true))edit(now)})
  }
  function download(text,name,mime){
    const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  function dataMenu(){
    const option=(key,symbol,title,desc)=>`<button class="option" data-action="${key}"><span class="tile">${icon(symbol)}</span>
      <span><strong>${title}</strong><small>${desc}</small></span>${icon('chevron-right',16)}</button>`
    dialog('Quản lý dữ liệu',`<p>${data.demo?'Đang dùng dữ liệu mẫu. ':''}Dữ liệu được lưu trên thiết bị. Hãy sao lưu trước khi xóa dữ liệu duyệt web hoặc chuyển thiết bị.</p>
      ${data.demo?option('start','plus','Bắt đầu với dữ liệu cá nhân','Xóa bản mẫu và nhập tài sản của bạn'):
        !session&&!data.snapshots.length&&!Object.keys(data.goals).length&&!loadError?option('sample','layers','Xem dữ liệu mẫu','Khám phá 12 tháng minh họa'):''}
      ${option('sync','lock','Đồng bộ thiết bị',sync.status())}
      ${option('json','download','Xuất JSON','Sao lưu toàn bộ lịch sử và mục tiêu')}
      ${option('csv','download','Xuất CSV','Mở bằng Excel hoặc ứng dụng bảng tính')}
      ${option('import','upload','Nhập dữ liệu','Khôi phục từ tệp JSON hoặc CSV của Finora')}
      <input hidden type="file" id="file" accept=".json,.csv,application/json,text/csv">
      <small>Tệp xuất chứa số liệu đầy đủ, kể cả khi chế độ ẩn đang bật. Hãy giữ tệp ở nơi riêng tư.</small>`)
    $('#file').onchange=async event=>{
      const input=event.target,file=input.files[0]
      if(!file) return
      try{
        if(file.size>32*1024*1024)throw new Error('Tệp vượt quá 32 MB.')
        if(!/\.(json|csv)$/i.test(file.name))throw new Error('Chỉ hỗ trợ tệp JSON hoặc CSV.')
        const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
        const next=/\.csv$/i.test(file.name)?db.fromCSV(content):db.fromJSON(content)
        if(!input.isConnected||!popup.open)return
        const convert=Boolean(session&&next.demo)
        const summary=`Tệp <strong>${escape(file.name)}</strong> gồm ${next.snapshots.length} tháng và ${Object.keys(next.goals).length} mục tiêu.`
        const notice=convert?' Tệp được đánh dấu là dữ liệu mẫu. Chỉ nhập nếu bạn muốn dùng các số liệu này làm dữ liệu cá nhân.':
          next.demo?' Đây là dữ liệu mẫu.':''
        const warning=session?' Thao tác này thay thế hồ sơ trên máy. Khi đồng bộ, các tháng và mục tiêu bị xóa cũng sẽ bị xóa trên tài khoản.':
          ' Toàn bộ dữ liệu hiện tại trên máy sẽ được thay thế.'
        confirmAction('Xác nhận nhập dữ liệu',summary+notice+warning+' Hãy xuất bản sao trước nếu cần giữ lại.',
          convert?'Nhập làm dữ liệu cá nhân':'Thay thế dữ liệu',()=>{
            const imported=convert?{...next,demo:false}:next
            return save(imported,latest(imported),'Đã nhập dữ liệu',true,!!loadError)
          },true)
      }catch(error){
        input.value=''
        failure(error instanceof TypeError?'Không đọc được tệp. Hãy dùng mã hóa UTF-8.':error.message)
      }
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
    synchronize:()=>sync.manual(),sync:()=>sync.menu(),close:()=>popup.close(),hide:()=>{state.hidden=!state.hidden;render()},
    explain:()=>dialog('Phân bổ tài sản','<p>Tỷ trọng từng nhóm bằng giá trị của nhóm chia cho tổng tài sản. Khoản cho vay được tính vào tài sản. Nợ phải trả chỉ được trừ khi tính tài sản ròng.</p>'),
    edit:key=>edit(key||state.month), start, data:dataMenu,
    editItem:key=>edit(state.month,key),
    jump:key=>{
      state.month=Model.shiftMonth(state.month,Number(key))
      state.filter=''
      render()
    },
    monthly:()=>$('.monthly').scrollIntoView({block:'center'}),
    details:()=>$('.table-panel')?.scrollIntoView({block:'start'}),
    duration:key=>{
      state.count=Number(key)
      render()
      document.querySelector('.period [aria-pressed="true"]')?.focus({preventScroll:true})
    },
    sample:()=>save(PFM.sample(),now,'Đã mở dữ liệu mẫu',true),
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
    delete:key=>confirmAction('Xóa bản cập nhật?',`Toàn bộ khoản đã lưu trong ${monthText(key).toLowerCase()} sẽ bị xóa. Các tháng khác được giữ nguyên.`,'Xóa tháng',()=>{
      const next={...data,snapshots:data.snapshots.filter(s=>s.month!==key)}
      save(next,state.month===key?latest(next):state.month,'Đã xóa bản cập nhật')
    },true),
    deleteGoal:y=>confirmAction('Xóa mục tiêu?',`Xóa mục tiêu năm ${y}? Các bản cập nhật tài sản được giữ nguyên.`,'Xóa mục tiêu',()=>{
      const goals={...data.goals}
      delete goals[y]
      save({...data,goals},state.month,'Đã xóa mục tiêu')
    },true),
    json:()=>download(db.toJSON(data),'Finora-'+now+'.json','application/json'),
    csv:()=>download(db.toCSV(data),'Finora-'+now+'.csv','text/csv'),
    import:()=>$('#file').click(),
    recover:async()=>{try{download(await LocalPFM.recover()??'','Finora-recovery.json','application/json')}catch(e){failure(e.message)}}
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('nav a[aria-current]') && state.filter){
      state.filter=''
      render()
    }
    const btn=event.target.closest('[data-action]')
    if(btn){
      try{handlers[btn.dataset.action](btn.dataset.key)}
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
  window.addEventListener('storage',e=>{
    if(e.key===db.key||e.key===null)failure('Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang.')
  })
  const sync=createSyncUI({session,unavailable,popup,dialog,download,failure,
    blocked:()=>!!loadError,
    update:record=>{
      if(record.revision===version)return
      if(document.querySelector('dialog[open]')&&db.toJSON(data)!==db.toJSON(record.data)){
        failure('Dữ liệu đã thay đổi. Hãy tải lại trước khi sửa tiếp.')
        return
      }
      const followLatest=state.month===latest(data)
      data=record.data
      version=record.revision
      if(followLatest)state.month=latest(data)
      render()
    }
  })
  render()
  sync.start()
})()
