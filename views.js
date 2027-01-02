(() => {
  const {t,language} = globalThis.FinoraLocale ?? require('./locale.js')
  const tr=(vi,en)=>language==='en'?en:vi
  const comparison=prev=>prev?t("so với {0}",prev.month.split('-').reverse().join('/')):t("Chưa có kỳ trước")
  const {categories,escape,icon,money,pct,monthText,compact} = PFM
  const {previous,totals,group,progress,change,shiftMonth} = Model
  const pages = {
    overview:['grid',t("Tổng quan"),t("Tổng quan tài sản")],assets:['wallet',t("Tài sản"),t("Danh sách tài sản")],
    history:['history',t("Lịch sử"),t("Lịch sử cập nhật")],goals:['target',t("Mục tiêu"),t("Mục tiêu tài chính")]
  }
  const masked='••••••'
  const amount=(value,hide)=>hide?masked:money(value)
  const action=(name,label,symbol,extra='')=>`<button class="icon-btn" title="${label}" aria-label="${label}" data-action="${name}" ${extra}>${icon(symbol,18)}</button>`
  const {header,heading,summary}=Overview
  function delta(n,prior,debt=false){
    const {amount,percent}=change(n,prior)
    if(amount===null) return '—'
    const type=amount===0?'flat':(amount>0)!==debt?'positive':'negative'
    const value=percent==null?(amount?t("Mới"):'0%'):pct(Math.abs(percent))
    const desc=amount===0?t("Không đổi"):(amount>0?(t("Tăng")+" "):(t("Giảm")+" "))+money(Math.abs(amount))
    return `<span class="delta ${type}" title="${desc}"><span class="sr-only">${desc} </span>${amount?icon(amount>0?'rise':'fall',14):''}${value}</span>`
  }
  const categoryName=k=>`<span class="cat"><span class="tile" style="color:${categories[k].color};background:${categories[k].color}18">${icon(categories[k].icon,18)}</span>${categories[k].label}</span>`
  function categoryTable({data,month,snapshot,hidden}){
    const prev=previous(data,month), groups=group(snapshot), last=group(prev), total=totals(snapshot).assets
    const keys=Object.keys(categories).filter(k=>last[k] || snapshot.items.some(item=>item.category===k))
      .sort((a,b)=>a==='debt'?1:b==='debt'?-1:groups[b]-groups[a])
    if(!keys.length) return `<div class="panel empty">${t("Tháng này chưa có khoản nào.")}</div>`
    const largest=keys.reduce((best,k)=>Math.abs(groups[k]-last[k])>Math.abs(groups[best]-last[best])?k:best,keys[0])
    const diff=groups[largest]-last[largest]
    const insight=!hidden && prev && diff?`<button class="driver" data-action="groupChart" data-key="${largest}"><span>${t("Thay đổi lớn nhất so với {0}", prev.month.split('-').reverse().join('/'))}</span><strong>${categories[largest].label} ${diff>0?t("tăng"):t("giảm")} ${money(Math.abs(diff))}</strong>${icon('chevron-right',15)}</button>`:''
    const history=Model.groupSeries(data,month,6).map(s=>s.groups)
    return `<section class="panel table-panel">
      <div class="panel-head"><h2>${t("Chi tiết tài sản")}</h2><a class="link" href="#assets">${t("Xem từng khoản {0}", icon('arrow',17))}</a></div>
      ${insight}
      <p class="comparison-note">${t("Biến động")} · ${comparison(prev)}</p>
      <div class="table-scroll"><table><thead><tr><th>${t("Nhóm tài sản")}</th><th>${t("Giá trị")}</th><th>${t("Tỷ trọng")}</th><th>${t("Biến động")}</th><th>${t("Xu hướng 6 tháng")}</th><th></th></tr></thead>
      <tbody>${keys.map(k=>{
        const isDebt=k==='debt', value=groups[k], share=total?value/total*100:0
        return `<tr data-action="groupChart" data-key="${k}">
          <td><button aria-haspopup="dialog" title="${t("Xem biến động theo tháng")}">${categoryName(k)}</button></td>
          <td><strong>${amount(value,hidden)}</strong></td>
          <td>${isDebt||!total||hidden?'—':`<span class="share"><span class="bar"><i style="width:${share}%;background:${categories[k].color}"></i></span>${pct(share)}</span>`}</td>
          <td>${prev&&!hidden?`<span class="change-value">${value>last[k]?'+':''}${money(value-last[k])}</span>${delta(value,last[k],isDebt)}`:'—'}</td>
          <td>${hidden?'—':Charts.spark(history.map(g=>g?.[k]),categories[k].color)}</td><td>${icon('chevron-right',16)}</td></tr>`
      }).join('')}</tbody></table></div></section>`
  }
  function assets(ctx){
    const {snapshot,hidden,filter,month,data}=ctx
    if(!snapshot) return Overview.empty(ctx)
    const prev=previous(data,month)
    const old=new Map((prev?.items||[]).map(item=>[item.id,item.value]))
    const items=snapshot.items.filter(item=>!filter||item.category===filter)
    return `<section class="panel table-panel"><div class="panel-head"><h2 id="asset-count" aria-live="polite">${t("{0} khoản", items.length)}</h2>
      <label class="picker"><select id="filter" aria-label="${t("Nhóm tài sản")}"><option value="">${t("Tất cả nhóm")}</option>
      ${Object.entries(categories).map(([k,c])=>`<option value="${k}" ${k===filter?'selected':''}>${c.label}</option>`).join('')}</select>${icon('down',15)}</label></div>
      <p class="comparison-note">${t("Biến động")} · ${comparison(prev)}</p>
      <div class="table-scroll"><table><thead><tr><th>${t("Tên khoản")}</th><th>${t("Nhóm")}</th><th>${t("Giá trị")}</th><th>${t("Biến động")}</th><th></th></tr></thead><tbody>
      ${items.map(item=>`<tr data-name="${escape(item.name)}"><td class="name">${escape(item.name)}${item.pricing&&!hidden?`<small class="pricing-note">${escape(Holdings.description(item.pricing))}</small>`:''}</td><td>${categoryName(item.category)}</td><td><strong>${amount(item.value,hidden)}</strong></td>
        <td>${hidden||!prev?'—':delta(item.value,old.get(item.id)??0,item.category==='debt')}</td>
        <td>${action('editItem',(t("Sửa")+" ")+escape(item.name),'pen',`data-key="${escape(item.id)}"`)}</td></tr>`).join('')}</tbody></table></div>
      ${!items.length?`<p class="empty">${t("Chưa có khoản nào trong nhóm này.")}</p>`:''}</section>`
  }
  function history(ctx){
    const {data,hidden}=ctx
    if(!data.snapshots.length) return Overview.empty(ctx)
    const labels=[t("Tháng"),t("Tổng tài sản"),t("Nợ phải trả"),t("Tài sản ròng"),t("Biến động"),t("Thao tác")]
    const years=new Map()
    for(let i=data.snapshots.length-1;i>=0;i--){
      const s=data.snapshots[i], year=s.month.slice(0,4)
      if(!years.has(year))years.set(year,[])
      years.get(year).push({...totals(s),month:s.month,prior:data.snapshots[i-1]})
    }
    return `<section class="panel table-panel"><div class="panel-head"><h2>${t("{0} tháng đã lưu", data.snapshots.length)}</h2>
      <button class="link" data-action="month">${t("{0} Chọn tháng", icon('calendar',17))}</button></div>
      ${[...years].map(([year,rows],index)=>{
        const first=rows.at(-1), last=rows[0], change=last.net-first.net
        return `<details class="year-section" ${index===0?'open':''}><summary class="history-year"><h3>${year} · ${t("{0} tháng đã lưu",rows.length)}</h3>
          <span>${t("Tài sản ròng")} · ${monthText(last.month)} <strong>${amount(last.net,hidden)}</strong></span>
          ${hidden||rows.length===1?'':`<span>${comparison(first)} <strong>${change>0?'+':''}${money(change)} ${delta(last.net,first.net)}</strong></span>`}</summary>
          <div class="table-scroll"><table aria-label="${year}"><thead><tr>${labels.map(label=>`<th>${label}</th>`).join('')}</tr></thead><tbody>
          ${rows.map(({month,assets,debt,net,prior})=>`<tr>
            <td><button class="link" data-action="open" data-key="${month}">${monthText(month)}</button></td>
            <td data-label="${labels[1]}">${amount(assets,hidden)}</td>
            <td data-label="${labels[2]}">${amount(debt,hidden)}</td>
            <td data-label="${labels[3]}"><strong>${amount(net,hidden)}</strong></td>
            <td data-label="${labels[4]}">${hidden?'—':`<span class="history-change">${prior?delta(net,totals(prior).net):''}<small>${comparison(prior)}</small></span>`}</td>
            <td><details class="month-actions" name="month-actions"><summary aria-label="${labels[5]} · ${monthText(month)}">${labels[5]}</summary>
              <button data-action="edit" data-key="${month}">${icon('pen',16)}${t("Sửa")}</button>
              <button data-action="delete" data-key="${month}">${icon('trash',16)}${t("Xóa tháng")}</button>
            </details></td></tr>`).join('')}</tbody></table></div></details>`
      }).join('')}</section>`
  }
  function goalPace(net,goal,month){
    if(net===null||!goal||net>=goal)return ''
    const remaining=12-Number(month.slice(-2))
    if(!remaining)return `<p>${tr('Tháng 12 là kỳ cuối của năm.','December is the final month of the year.')}</p>`
    const label=tr(`Tài sản ròng cần tăng bình quân mỗi tháng trong ${remaining} tháng còn lại`,
      `Average monthly net worth increase needed over the remaining ${remaining} ${remaining===1?'month':'months'}`)
    return `<div class="progress-text goal-pace"><span>${label}</span><strong>${money(Math.ceil((goal-net)/remaining))}</strong></div>`
  }
  function goals(ctx){
    const {data,month,snapshot,hidden}=ctx
    const year=ctx.goalYear||month.slice(0,4), goal=data.goals[year]
    const yearSnapshot=data.snapshots.findLast(s=>s.month.startsWith(year))
    const yearMonth=yearSnapshot?.month||year+'-12'
    const net=yearSnapshot?totals(yearSnapshot).net:null
    const ratio=progress(net,goal)
    const years=[...new Set([...Object.keys(data.goals),...data.snapshots.map(s=>s.month.slice(0,4))])].sort((a,b)=>b.localeCompare(a))
    const target=`<section class="panel target"><div class="goal-banner">${Overview.hills()}<div class="panel-head"><h2>${t("Mục tiêu năm {0}", year)}</h2>${goal?action('goal',t("Sửa mục tiêu"),'pen',`data-key="${year}"`):''}</div>
      ${goal?`<strong class="balance">${amount(goal,hidden)}</strong></div>
      ${!yearSnapshot?`<p>${t("Cập nhật tài sản trong tháng để xem tiến độ.")}</p>`:hidden?'':`<div class="progress-text"><span>${t("Tài sản ròng")} · ${monthText(yearMonth)}</span><strong>${money(net)}</strong></div><div class="progress-text"><span>${t("Đã đạt")}</span><strong>${pct(ratio)}</strong></div>
      <div class="bar"><i style="width:${Math.max(0,Math.min(100,ratio))}%"></i></div>
      <div class="progress-text">${net===goal?`<strong>${t("Đã đạt mục tiêu")}</strong>`:`<span>${net>goal?t("Vượt mục tiêu"):t("Còn thiếu")}</span><strong>${money(Math.abs(goal-net))}</strong>`}</div>
      ${goalPace(net,goal,yearMonth)}`}`:
      `</div><p>${t("Đặt giá trị tài sản ròng bạn muốn đạt được vào cuối năm.")}</p><button data-action="goal" data-key="${year}" class="btn primary">${t("Đặt mục tiêu")}</button>`}
      </section>`
    const rows=years.map(y=>{
      const last=data.snapshots.findLast(s=>s.month.startsWith(y))
      const actual=last?totals(last).net:null
      const actualLabel=tr('Tài sản ròng thực tế','Actual net worth')
      const selected=y===year
      return `<tr class="goal-year-row" data-action="goalYear" data-key="${y}" aria-selected="${selected}"><th scope="row"><button class="link goal-year-button" data-action="goalYear" data-key="${y}" aria-pressed="${selected}" aria-label="${t("Mục tiêu của năm đã chọn")} ${y}">${y}</button></th><td>${data.goals[y]?amount(data.goals[y],hidden):'—'}</td><td>${last?monthText(last.month):'—'}</td>
      <td data-label="${actualLabel}">${actual==null?'—':amount(actual,hidden)}</td>
      <td>${hidden||!last||!data.goals[y]?'—':pct(progress(actual,data.goals[y]))}</td>
      <td>${data.goals[y]?action('goal',t("Chỉnh sửa"),'pen',`data-key="${y}"`):action('goal',t("Đặt mục tiêu"),'plus',`data-key="${y}"`)}${data.goals[y]?action('deleteGoal',t("Xóa mục tiêu"),'trash',`data-key="${y}"`):''}</td></tr>`
    })
    return `<div class="panels">${Charts.trend({...ctx,metric:'net',goalYear:year})}${target}</div>${rows.length?`<section class="panel table-panel"><div class="panel-head"><h2>${t("Mục tiêu theo năm")}</h2></div><div class="table-scroll"><table><thead><tr><th>${t("Năm")}</th><th>${t("Mục tiêu")}</th><th>${t("Cập nhật gần nhất")}</th><th>${tr('Tài sản ròng thực tế','Actual net worth')}</th><th>${t("Tiến độ")}</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`:''}`
  }
  function overview(ctx){
    if(!ctx.snapshot)return Overview.empty(ctx)
    return summary(ctx)+`<div class="panels">${Charts.trend(ctx)}${Charts.allocation(ctx)}</div>
      <details class="report-details" open><summary class="panel">${tr("Chi tiết nhóm tài sản và phân bổ theo tháng","Category details and monthly allocation")}</summary>
        ${categoryTable(ctx)}${Charts.monthly(ctx)}
      </details>`
  }
  function dataSettings({demo,account,status,backupTitle,passwordTitle,hidden}){
    const tr=(vi,en)=>FinoraLocale.language==='en'?en:vi
    const item=(key,symbol,title,description='')=>`<button class="data-option" data-action="${key}">${icon(symbol,20)}<span><strong>${title}</strong>${description?`<small>${description}</small>`:''}</span></button>`
    const group=(title,items)=>`<section class="settings-group"><h3>${title}</h3>${items}</section>`
    return `<p>${demo?tr('Bạn đang xem dữ liệu mẫu.','You are viewing sample data.'):status}</p>
      ${demo?'':group(tr('Tài khoản','Account'),
        item('sync','lock',account?tr('Tài khoản và đăng xuất','Account and sign out'):tr('Đăng nhập để lưu lâu dài','Sign in to keep data'),
          account?tr('Đăng xuất để rời tài khoản trên thiết bị này.','Sign out to leave this account on this device.'):'')
        )}
      ${!demo&&passwordTitle?group(tr('Bảo mật','Security'),
        item('lockNow','lock',tr('Khóa Finora','Lock Finora'),tr('Cần mật khẩu để xem lại dữ liệu.','Require your password to view data again.'))+
        item('password','lock',passwordTitle,tr('Sau khi đổi, hãy lưu mã khôi phục mới.','Save the new recovery code after changing your password.'))):''}
      ${group(tr('Sao lưu và khôi phục','Backup and restore'),
        item('backup','lock',backupTitle,tr('Tệp .finora có mật khẩu riêng','Password-protected .finora file'))+
        item('pickImport','upload',tr('Nhập từ tệp','Import from file'),'.finora, CSV, JSON')+
        (account&&!demo?item('versions','history',tr('Khôi phục phiên bản trước','Restore an earlier version')):''))}
      ${group(tr('Xuất dữ liệu','Export data'),
        item('csv','download',tr('Xuất bảng tính (.CSV)','Export spreadsheet (.CSV)'))+
        item('json','download',tr('Xuất dữ liệu nâng cao (.JSON)','Export advanced data (.JSON)'))+
        `<p>${tr('Tệp CSV và JSON không có mật khẩu. Ai có tệp đều có thể đọc số liệu.','CSV and JSON files have no password. Anyone with the file can read your figures.')}</p>`)}
      ${group(tr('Tùy chọn','Preferences'),
        item('language','settings',tr('Switch to English','Chuyển sang tiếng Việt')))}
      ${group(tr('Trợ giúp','Help'),
        item('guide','info',tr('Hướng dẫn sử dụng','Getting started'))+item('about','info',t('Giới thiệu & liên lạc'))+(
        demo?item('start','layers',t('Thoát chế độ mẫu'))+item('personal','plus',tr('Sao chép dữ liệu mẫu','Copy sample data')):
        item('sample','layers',t('Xem dữ liệu mẫu'))))}
      <input type="file" id="file" hidden accept=".finora,.json,.csv">`
  }
  globalThis.Views={pages,header,heading,overview,assets,history,goals,action,dataSettings}
})()
