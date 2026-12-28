(() => {
  const {categories,escape,icon,money,pct,monthText,compact} = PFM
  const {previous,totals,group,progress,change,shiftMonth} = Model
  const pages = {
    overview:['grid','Tổng quan','Tổng quan tài sản'],assets:['wallet','Tài sản','Danh sách tài sản'],
    history:['history','Lịch sử','Lịch sử cập nhật'],goals:['target','Mục tiêu','Mục tiêu tài chính']
  }
  const masked='••••••'
  const amount=(value,hide)=>hide?masked:money(value)
  const action=(name,label,symbol,extra='')=>`<button class="icon-btn" title="${label}" aria-label="${label}" data-action="${name}" ${extra}>${icon(symbol,18)}</button>`
  const {header,heading,summary}=Overview
  function delta(n,prior,debt=false){
    const {amount,percent}=change(n,prior)
    if(amount===null) return '—'
    const type=amount===0?'flat':(amount>0)!==debt?'positive':'negative'
    const value=percent==null?(amount?'Mới':'0%'):pct(Math.abs(percent))
    const desc=amount===0?'Không đổi':(amount>0?'Tăng ':'Giảm ')+money(Math.abs(amount))
    return `<span class="delta ${type}" title="${desc}"><span class="sr-only">${desc} </span>${amount?icon(amount>0?'rise':'fall',14):''}${value}</span>`
  }
  const categoryName=k=>`<span class="cat"><span class="tile" style="color:${categories[k].color};background:${categories[k].color}18">${icon(categories[k].icon,18)}</span>${categories[k].label}</span>`
  function empty({data}){
    return `<section class="panel empty"><div class="tile">${icon('wallet',25)}</div><h2>${data.snapshots.length?'Tháng này chưa có dữ liệu':'Thêm tài sản đầu tiên'}</h2>
      <p>${data.snapshots.length?'Chọn tháng đã lưu hoặc tạo bản cập nhật cho tháng này.':'Ghi lại số dư tài sản và nợ để bắt đầu theo dõi biến động.'}</p>
      <button class="btn primary" data-action="edit">${icon('plus',18)} Cập nhật tài sản</button>
      <button class="btn" data-action="data">${icon('upload',17)} Nhập dữ liệu</button></section>`
  }
  function categoryTable({data,month,snapshot,hidden}){
    const prev=previous(data,month), groups=group(snapshot), last=group(prev), total=totals(snapshot).assets
    const keys=Object.keys(categories).filter(k=>last[k] || snapshot.items.some(item=>item.category===k))
      .sort((a,b)=>a==='debt'?1:b==='debt'?-1:groups[b]-groups[a])
    if(!keys.length) return '<div class="panel empty">Tháng này chưa có khoản nào.</div>'
    const largest=keys.reduce((best,k)=>Math.abs(groups[k]-last[k])>Math.abs(groups[best]-last[best])?k:best,keys[0])
    const diff=groups[largest]-last[largest]
    const insight=!hidden && prev && diff?`<button class="driver" data-action="groupChart" data-key="${largest}"><span>Thay đổi lớn nhất so với ${prev.month.split('-').reverse().join('/')}</span><strong>${categories[largest].label} ${diff>0?'tăng':'giảm'} ${money(Math.abs(diff))}</strong>${icon('chevron-right',15)}</button>`:''
    const history=Model.groupSeries(data,month,6).map(s=>s.groups)
    return `<section class="panel table-panel">
      <div class="panel-head"><h2>Chi tiết tài sản</h2><a class="link" href="#assets">Xem từng khoản ${icon('arrow',17)}</a></div>
      ${insight}
      <div class="table-scroll"><table><thead><tr><th>Nhóm tài sản</th><th>Giá trị</th><th>Tỷ trọng</th><th>Biến động</th><th>Xu hướng 6 tháng</th><th></th></tr></thead>
      <tbody>${keys.map(k=>{
        const isDebt=k==='debt', value=groups[k], share=total?value/total*100:0
        return `<tr data-action="groupChart" data-key="${k}">
          <td><button aria-haspopup="dialog" title="Xem biến động theo tháng">${categoryName(k)}</button></td>
          <td><strong>${amount(value,hidden)}</strong></td>
          <td>${isDebt||!total||hidden?'—':`<span class="share"><span class="bar"><i style="width:${share}%;background:${categories[k].color}"></i></span>${pct(share)}</span>`}</td>
          <td>${prev&&!hidden?`<span class="change-value">${value>last[k]?'+':''}${money(value-last[k])}</span>${delta(value,last[k],isDebt)}`:'—'}</td>
          <td>${hidden?'—':Charts.spark(history.map(g=>g?.[k]),categories[k].color)}</td><td>${icon('chevron-right',16)}</td></tr>`
      }).join('')}</tbody></table></div></section>`
  }
  function assets(ctx){
    const {snapshot,hidden,filter,month,data}=ctx
    if(!snapshot) return empty(ctx)
    const prev=previous(data,month)
    const old=new Map((prev?.items||[]).map(item=>[item.id,item.value]))
    const items=snapshot.items.filter(item=>!filter||item.category===filter)
    return summary(ctx)+`<section class="panel table-panel"><div class="panel-head"><h2>Các khoản đã lưu (${items.length})</h2>
      <label class="picker"><select id="filter" aria-label="Nhóm tài sản"><option value="">Tất cả nhóm</option>
      ${Object.entries(categories).map(([k,c])=>`<option value="${k}" ${k===filter?'selected':''}>${c.label}</option>`).join('')}</select>${icon('down',15)}</label></div>
      <div class="table-scroll"><table><thead><tr><th>Tên khoản</th><th>Nhóm</th><th>Giá trị</th><th>Biến động</th><th></th></tr></thead><tbody>
      ${items.map(item=>`<tr><td class="name">${escape(item.name)}${item.pricing&&!hidden?`<small class="pricing-note">${escape(Holdings.description(item.pricing))}</small>`:''}</td><td>${categoryName(item.category)}</td><td><strong>${amount(item.value,hidden)}</strong></td>
        <td>${hidden||!prev?'—':delta(item.value,old.get(item.id)??0,item.category==='debt')}</td>
        <td>${action('editItem','Sửa '+escape(item.name),'pen',`data-key="${escape(item.id)}"`)}</td></tr>`).join('')}</tbody></table></div>
      ${!items.length?'<p class="empty">Chưa có khoản nào trong nhóm này.</p>':''}</section>`
  }
  function history(ctx){
    const {data,hidden}=ctx
    if(!data.snapshots.length) return empty(ctx)
    return `<section class="panel table-panel"><div class="panel-head"><h2>${data.snapshots.length} tháng đã lưu</h2>
      <button class="link" data-action="month">${icon('calendar',17)} Chọn tháng</button></div>
      <div class="table-scroll"><table><thead><tr><th>Tháng</th><th>Tổng tài sản</th><th>Nợ phải trả</th><th>Tài sản ròng</th><th>Biến động</th><th>Thao tác</th></tr></thead><tbody>
      ${[...data.snapshots].reverse().map((s,i,all)=>{
        const {assets,debt,net}=totals(s)
        return `<tr><td><button class="link" data-action="open" data-key="${s.month}">${monthText(s.month)}</button></td>
          <td>${amount(assets,hidden)}</td><td>${amount(debt,hidden)}</td><td><strong>${amount(net,hidden)}</strong></td>
          <td>${hidden||!all[i+1]?'—':delta(net,totals(all[i+1]).net)}</td><td>
          ${action('edit','Sửa','pen',`data-key="${s.month}"`)}${action('delete','Xóa tháng','trash',`data-key="${s.month}"`)}</td></tr>`
      }).join('')}</tbody></table></div></section>`
  }
  function goals(ctx){
    const {data,month,snapshot,hidden}=ctx
    const year=month.slice(0,4), goal=data.goals[year], net=totals(snapshot).net
    const ratio=progress(net,goal)
    const target=`<section class="panel target"><div class="panel-head"><h2>Mục tiêu năm ${year}</h2>${action('goal','Sửa mục tiêu','pen')}</div>
      ${goal?`<strong class="balance">${amount(goal,hidden)}</strong>
      ${!snapshot?'<p>Cập nhật tài sản trong tháng để xem tiến độ.</p>':hidden?'':`<div class="progress-text"><span>Đã đạt</span><strong>${pct(ratio)}</strong></div>
      <div class="bar"><i style="width:${Math.max(0,Math.min(100,ratio))}%"></i></div>
      <div class="progress-text"><span>Tài sản ròng</span><strong>${money(net)}</strong></div>
      <div class="progress-text"><span>${net>=goal?'Vượt mục tiêu':'Còn thiếu'}</span><strong>${money(Math.abs(goal-net))}</strong></div>`}`:
      '<p>Đặt giá trị tài sản ròng bạn muốn đạt được vào cuối năm.</p><button data-action="goal" class="btn primary">Đặt mục tiêu</button>'}
      </section>`
    const rows=Object.keys(data.goals).reverse().map(y=>{
      const last=data.snapshots.findLast(s=>s.month.startsWith(y))
      return `<tr><td>${y}</td><td>${amount(data.goals[y],hidden)}</td><td>${last?monthText(last.month):'—'}</td>
      <td>${hidden||!last?'—':pct(progress(totals(last).net,data.goals[y]))}</td>
      <td>${action('goal','Chỉnh sửa','pen',`data-key="${y}"`)}${action('deleteGoal','Xóa mục tiêu','trash',`data-key="${y}"`)}</td></tr>`
    })
    return `<div class="panels">${Charts.trend({...ctx,metric:'net'})}${target}</div>${rows.length?`<section class="panel table-panel"><div class="panel-head"><h2>Mục tiêu theo năm</h2></div><div class="table-scroll"><table><thead><tr><th>Năm</th><th>Mục tiêu</th><th>Cập nhật gần nhất</th><th>Tiến độ</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`:''}`
  }
  function overview(ctx){
    return !ctx.snapshot?Overview.empty(ctx):summary(ctx)+`<div class="panels">${Charts.trend(ctx)}${Charts.allocation(ctx)}</div>`+categoryTable(ctx)+Charts.monthly(ctx)
  }
  globalThis.Views={pages,header,heading,overview,assets,history,goals,action}
})()
