(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')

  // An import has no shared history. A missing key never means deletion.
  function planImport(data,next,loadError){
    if(data.demo||loadError)return null
    const merged=structuredClone(data), conflicts=[]
    const saved=new Map(data.snapshots.map(s=>[s.month,s]))
    for(const item of next.snapshots){
      if(!saved.has(item.month))merged.snapshots.push(item)
      else if(JSON.stringify(saved.get(item.month))!==JSON.stringify(item))
        conflicts.push({kind:'month',key:item.month})
    }
    merged.snapshots.sort((a,b)=>a.month.localeCompare(b.month))
    for(const [key,value] of Object.entries(next.goals)){
      if(!Object.hasOwn(data.goals,key))merged.goals[key]=value
      else if(data.goals[key]!==value)conflicts.push({kind:'goal',key})
    }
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
      if(choices[i]!=='file')throw new Error(t("Hãy chọn bản giữ lại cho từng kỳ khác nhau."))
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
    return t("{0} tháng{1} · {2} khoản · {3} mục tiêu", snapshots.length, period, count, Object.keys(goals).length)
  }

  function showImport({next,name,data,session,loadError,dialog,save,showDemo,failure,latest,confirmAction}){
    const {escape,monthText,money,icon}=PFM
    const find=id=>document.getElementById(id)
    const plan=planImport(data,next,loadError)
    const last=next.snapshots.at(-1)
    const tr=(vi,en)=>FinoraLocale.language==='en'?en:vi
    const target=session?(t("tài khoản")+" ")+escape(session.email):tr("dữ liệu dùng thử","temporary guest")
    const warning=session?tr(" Thao tác ghi trực tiếp vào tài khoản."," This writes to your account."):''
    const safety=session?tr("Bản trước được lưu trong lịch sử máy chủ.","The previous version stays in server history."):tr("Chế độ dùng thử không có lịch sử khôi phục.","Guest sessions have no recovery history.")
    const removed=data.snapshots.filter(s=>!next.snapshots.some(item=>item.month===s.month)).length
    const removedGoals=Object.keys(data.goals).filter(y=>!Object.hasOwn(next.goals,y)).length
    const impact=tr('Số tháng và mục tiêu bị xóa','Months and goals removed')+' · '+removed+' / '+removedGoals
    const option=(id,symbol,title,detail)=>`<button class="option" id="${id}"><span class="tile">${icon(symbol,18)}</span>
      <span><strong>${title}</strong><small>${detail}</small></span>${icon('chevron-right',16)}</button>`
    const first=plan&&!data.snapshots.length&&!Object.keys(data.goals).length
    const commit=profile=>save({...profile,demo:false},latest(profile),t("Đã nhập dữ liệu"),true,!!loadError,'Trước khi nhập tệp')
    function accept(profile){
      if(!next.demo)return commit(profile)
      confirmAction(t("Nhập làm dữ liệu cá nhân?"),t("Các số liệu mẫu đã chọn sẽ được lưu vào hồ sơ {0}.{1}", target, warning),
        t("Nhập làm dữ liệu cá nhân"),()=>commit(profile))
    }

    function preview(){
      const lastItems=last?`<fieldset><legend>${t("{0} · {1} khoản", monthText(last.month), last.items.length)}</legend>
        ${last.items.slice(0,3).map(itemLine).join('')||`<small>${t("Tháng trống")}</small>`}
        ${last.items.length>3?`<details><summary>${t("Xem thêm {0} khoản", last.items.length-3)}</summary>${last.items.slice(3).map(itemLine).join('')}</details>`:''}</fieldset>`:''
      const years=Object.keys(next.goals)
      dialog(t("Xem trước dữ liệu"),`<p><strong>${escape(name)}</strong><br>${summary(next)}</p>
        ${lastItems}
        ${years.length?`<details><summary>${t("Mục tiêu năm ({0})", years.length)}</summary>${years.map(y=>`<small>${y} · ${money(next.goals[y])}</small>`).join('')}</details>`:''}
        ${next.demo?`<p>${t("Đây là dữ liệu mẫu. Chỉ nhập vào hồ sơ cá nhân nếu số liệu này thuộc về bạn.")}</p>`:''}
        ${next.demo&&!loadError&&next!==data?option('preview-demo','layers',t("Xem riêng trong chế độ mẫu"),t("Giữ nguyên hồ sơ cá nhân")):''}
        <p>${t("Nhập vào hồ sơ {0}.{1}", target, warning)}</p>
        ${plan&&!first?`<p>${t("{0} tháng mới · {1} mục tiêu mới · {2} kỳ khác số liệu", plan.months, plan.goals, plan.conflicts.length)}</p>`:''}
        ${plan?.conflicts.length?option('import-merge','layers',t("Hợp nhất dữ liệu"),t("Thêm kỳ mới và chọn bản giữ lại khi khác số liệu")):''}
        ${!first&&plan&&(plan.months||plan.goals)?option('import-missing','plus',t("Chỉ thêm phần còn thiếu"),t("Giữ nguyên mọi tháng và mục tiêu hiện có")):''}
        ${first?'':option('import-replace','upload',t("Thay thế toàn bộ"),t("Xóa cả các kỳ không có trong tệp"))}
        ${first?'':'<small>'+safety+'</small>'}<div class="popup-foot"><button class="btn" data-action="close">${t("Hủy")}</button>
        ${first?'<button class="btn primary" id="import-first">'+(next.demo?t("Nhập làm dữ liệu cá nhân"):t("Nhập dữ liệu"))+'</button>':''}</div>`)
      if(find('preview-demo'))find('preview-demo').onclick=()=>confirmAction(t("Xem riêng trong chế độ mẫu"),
        t("Tệp sẽ thay thế bản mẫu trên thiết bị. Hồ sơ cá nhân được giữ nguyên."),
        t("Mở bản mẫu"),()=>showDemo(next).catch(e=>failure(e.message)))
      if(find('import-merge'))find('import-merge').onclick=merge
      if(find('import-missing'))find('import-missing').onclick=()=>accept(plan.merged)
      if(first){find('import-first').onclick=()=>commit(next);return}
      find('import-replace').onclick=()=>confirmAction(t("Thay thế toàn bộ hồ sơ?"),
        `${impact}<br>${t("Thay toàn bộ hồ sơ {0} bằng", target)} <strong>${escape(name)}</strong> ${t("({0}). Các kỳ không có trong tệp sẽ bị xóa.{1} {2}", summary(next), warning, safety)}`,
        next.demo?t("Nhập làm dữ liệu cá nhân"):t("Thay thế dữ liệu"),()=>commit(next),true)
    }

    function merge(){
      const describe=(profile,{kind,key})=>{
        if(kind==='goal')return money(profile.goals[key])
        const {items}=profile.snapshots.find(s=>s.month===key)
        return items.map(itemLine).join('')||t("Tháng trống")
      }
      dialog(t("Hợp nhất dữ liệu"),`<p>${t("Chọn bản giữ lại cho từng kỳ. Mỗi lựa chọn áp dụng cho toàn bộ tháng hoặc mục tiêu năm.")}</p>
        <form id="import-choices">${plan.conflicts.map((c,i)=>`<fieldset>
          <legend>${c.kind==='month'?monthText(c.key):(t("Mục tiêu")+" ")+c.key}</legend>
          <p>${t("Hiện tại")}<br>${describe(data,c)}</p><p>${t("Trong tệp")}<br>${describe(next,c)}</p>
          <label>${t("Giữ bản")} <select required id="import-choice-${i}"><option value="">${t("Chọn bản")}</option>
          <option value="current">${t("Hiện tại")}</option><option value="file">${t("Trong tệp")}</option></select></label>
        </fieldset>`).join('')}
        <p>${t("Sau hợp nhất · {0} tháng · {1} mục tiêu.{2}", plan.merged.snapshots.length, Object.keys(plan.merged.goals).length, warning)}</p>
        <div class="popup-foot"><button type="button" class="btn" id="import-back">${t("Quay lại")}</button>
        <button class="btn primary">${t("Xác nhận hợp nhất")}</button></div></form>`)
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
