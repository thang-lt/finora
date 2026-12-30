(() => {
  'use strict'

  // An import has no shared history. A missing key never means deletion.
  function planImport(data,next,loadError){
    if(data.demo||loadError)return null
    const empty={snapshots:[],goals:{}}
    const {merged,conflicts}=SyncPFM.merge(empty,data,next)
    const months=merged.snapshots.length-data.snapshots.length
    const goals=Object.keys(merged.goals).length-Object.keys(data.goals).length
    return {merged,conflicts,months,goals}
  }

  function combine(plan,next,choices){
    const months=new Map(plan.merged.snapshots.map(s=>[s.month,s]))
    const incoming=new Map(next.snapshots.map(s=>[s.month,s]))
    const goals={...plan.merged.goals}
    plan.conflicts.forEach(({kind,key},i)=>{
      if(choices[i]==='current')return
      if(choices[i]!=='file')throw new Error('Hãy chọn bản giữ lại cho từng kỳ khác nhau.')
      if(kind==='month')months.set(key,incoming.get(key))
      else goals[key]=next.goals[key]
    })
    return {...plan.merged,goals,snapshots:[...months.values()]}
  }

  function itemLine(item){
    const {escape,categories,money}=PFM
    const variant=item.variant?' · '+escape(item.variant):''
    const price=item.pricing?' · '+escape(Holdings.description(item.pricing)):''
    return `<small>${escape(item.name)}${variant} · ${categories[item.category].label}${price} · ${money(item.value)}</small>`
  }

  function summary(profile){
    const {snapshots,goals}=profile
    const period=snapshots.length>1?` (${snapshots[0].month} – ${snapshots.at(-1).month})`:''
    const count=snapshots.reduce((n,s)=>n+s.items.length,0)
    return `${snapshots.length} tháng${period} · ${count} khoản · ${Object.keys(goals).length} mục tiêu`
  }

  function showImport({next,name,data,session,loadError,dialog,save,showDemo,failure,latest,confirmAction}){
    const {escape,monthText,money,icon}=PFM
    const find=id=>document.getElementById(id)
    const plan=planImport(data,next,loadError)
    const last=next.snapshots.at(-1)
    const target=session?'tài khoản '+escape(session.email):'khách trên trình duyệt này'
    const warning=session?' Các thay đổi sẽ áp dụng trên các thiết bị khác khi đồng bộ.':''
    const safety=loadError?'Hãy tải bản gốc trước khi thay thế hồ sơ bị lỗi.':
      'Finora lưu bản cũ trong lịch sử phục hồi trên máy 30 ngày khi dữ liệu thay đổi.'
    const option=(id,symbol,title,detail)=>`<button class="option" id="${id}"><span class="tile">${icon(symbol,18)}</span>
      <span><strong>${title}</strong><small>${detail}</small></span>${icon('chevron-right',16)}</button>`
    const first=plan&&!data.snapshots.length&&!Object.keys(data.goals).length
    const commit=profile=>save({...profile,demo:false},latest(profile),'Đã nhập dữ liệu',true,!!loadError,'Trước khi nhập tệp')
    function accept(profile){
      if(!next.demo)return commit(profile)
      confirmAction('Nhập làm dữ liệu cá nhân?',`Các số liệu mẫu đã chọn sẽ được lưu vào hồ sơ ${target}.${warning}`,
        'Nhập làm dữ liệu cá nhân',()=>commit(profile))
    }

    function preview(){
      const lastItems=last?`<fieldset><legend>${monthText(last.month)} · ${last.items.length} khoản</legend>
        ${last.items.slice(0,3).map(itemLine).join('')||'<small>Tháng trống</small>'}
        ${last.items.length>3?`<details><summary>Xem thêm ${last.items.length-3} khoản</summary>${last.items.slice(3).map(itemLine).join('')}</details>`:''}</fieldset>`:''
      const years=Object.keys(next.goals)
      dialog('Xem trước dữ liệu',`<p><strong>${escape(name)}</strong><br>${summary(next)}</p>
        ${lastItems}
        ${years.length?`<details><summary>Mục tiêu năm (${years.length})</summary>${years.map(y=>`<small>${y} · ${money(next.goals[y])}</small>`).join('')}</details>`:''}
        ${next.demo?'<p>Đây là dữ liệu mẫu. Chỉ nhập vào hồ sơ cá nhân nếu số liệu này thuộc về bạn.</p>':''}
        ${next.demo&&!loadError&&next!==data?option('preview-demo','layers','Xem riêng trong chế độ mẫu','Giữ nguyên hồ sơ cá nhân'):''}
        <p>Nhập vào hồ sơ ${target}.${warning}</p>
        ${plan&&!first?`<p>${plan.months} tháng mới · ${plan.goals} mục tiêu mới · ${plan.conflicts.length} kỳ khác số liệu</p>`:''}
        ${plan?.conflicts.length?option('import-merge','layers','Hợp nhất dữ liệu','Thêm kỳ mới và chọn bản giữ lại khi khác số liệu'):''}
        ${!first&&plan&&(plan.months||plan.goals)?option('import-missing','plus','Chỉ thêm phần còn thiếu','Giữ nguyên mọi tháng và mục tiêu hiện có'):''}
        ${first?'':option('import-replace','upload','Thay thế toàn bộ','Xóa cả các kỳ không có trong tệp')}
        ${first?'':'<small>'+safety+'</small>'}<div class="popup-foot"><button class="btn" data-action="close">Hủy</button>
        ${first?'<button class="btn primary" id="import-first">'+(next.demo?'Nhập làm dữ liệu cá nhân':'Nhập dữ liệu')+'</button>':''}</div>`)
      if(find('preview-demo'))find('preview-demo').onclick=()=>confirmAction('Xem riêng trong chế độ mẫu',
        'Tệp sẽ thay thế bản mẫu trên thiết bị. Hồ sơ cá nhân được giữ nguyên.',
        'Mở bản mẫu',()=>showDemo(next).catch(e=>failure(e.message)))
      if(find('import-merge'))find('import-merge').onclick=merge
      if(find('import-missing'))find('import-missing').onclick=()=>accept(plan.merged)
      if(first){find('import-first').onclick=()=>commit(next);return}
      find('import-replace').onclick=()=>confirmAction('Thay thế toàn bộ hồ sơ?',
        `Thay toàn bộ hồ sơ ${target} bằng <strong>${escape(name)}</strong> (${summary(next)}). Các kỳ không có trong tệp sẽ bị xóa.${warning} ${safety}`,
        next.demo?'Nhập làm dữ liệu cá nhân':'Thay thế dữ liệu',()=>commit(next),true)
    }

    function merge(){
      const describe=(profile,{kind,key})=>{
        if(kind==='goal')return money(profile.goals[key])
        const {items}=profile.snapshots.find(s=>s.month===key)
        return items.map(itemLine).join('')||'Tháng trống'
      }
      dialog('Hợp nhất dữ liệu',`<p>Chọn bản giữ lại cho từng kỳ. Mỗi lựa chọn áp dụng cho toàn bộ tháng hoặc mục tiêu năm.</p>
        <form id="import-choices">${plan.conflicts.map((c,i)=>`<fieldset>
          <legend>${c.kind==='month'?monthText(c.key):'Mục tiêu '+c.key}</legend>
          <p>Hiện tại<br>${describe(data,c)}</p><p>Trong tệp<br>${describe(next,c)}</p>
          <label>Giữ bản <select required id="import-choice-${i}"><option value="">Chọn bản</option>
          <option value="current">Hiện tại</option><option value="file">Trong tệp</option></select></label>
        </fieldset>`).join('')}
        <p>Sau hợp nhất · ${plan.merged.snapshots.length} tháng · ${Object.keys(plan.merged.goals).length} mục tiêu.${warning}</p>
        <div class="popup-foot"><button type="button" class="btn" id="import-back">Quay lại</button>
        <button class="btn primary">Xác nhận hợp nhất</button></div></form>`)
      find('import-back').onclick=preview
      find('import-choices').onsubmit=event=>{
        event.preventDefault()
        const choices=plan.conflicts.map((_,i)=>find('import-choice-'+i).value)
        try{accept(combine(plan,next,choices))}catch(error){failure(error.message)}
      }
    }
    preview()
  }

  globalThis.showImport=showImport
  if(typeof module!=='undefined')module.exports={planImport,combine}
})()
