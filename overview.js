(() => {
  const {t,language} = globalThis.FinoraLocale ?? require('./locale.js')
  const {icon,money,compact,pct,categories,monthText}=PFM
  const {previous,totals,progress,change,shiftMonth}=Model
  const palette={bank:'#008360',stock:'#81bbae',gold:'#e8ad52',fund:'#758ac3',cash:'#d97b60',loan:'#b1b4a4',property:'#9a7aa9',other:'#417392',debt:'#bd503b'}
  for(const [k,color] of Object.entries(palette)) categories[k].color=color
  const symbol=`<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><path fill="currentColor" d="M1 32 10 6Q11 3 14 3H36L32 11H18L11 32ZM15 26 19 15H31L27 22H21L19 26Z"/></svg>`
  const pageTitles={overview:t("Tổng quan tài sản"),assets:t("Danh sách tài sản"),goals:t("Mục tiêu tài chính"),history:t("Lịch sử cập nhật")}
  function homeLink(){
    const offline=globalThis.location?.protocol==='file:'
    const label=offline?t("Tổng quan"):t("Trang chủ Finora")
    return `<a class="logo" href="${offline?'#overview':language==='en'?'/en/':'/'}" aria-label="${label}">${symbol}Finora</a>`
  }
  function header({page,hidden}){
    const links={overview:['grid',t("Tổng quan")],assets:['wallet',t("Tài sản")],history:['history',t("Lịch sử")],goals:['target',t("Mục tiêu")]}
    return `<div class="wrap topbar">${homeLink()}
      <nav aria-label="${t("Điều hướng chính")}">${Object.entries(links).map(([k,[symbol,label]])=>`<a href="#${k}" ${page===k?'aria-current="page"':''}>${icon(symbol,21)}${label}</a>`).join('')}</nav>
      <div class="controls">
        <button type="button" class="icon-btn app-language" data-action="language"
          aria-label="${FinoraLocale.language==='en'?'Chuyển sang tiếng Việt':'Switch to English'}"
          title="${FinoraLocale.language==='en'?'Chuyển sang tiếng Việt':'Switch to English'}">${FinoraLocale.language==='en'?'EN':'VI'}</button>
        <button class="icon-btn" data-action="hide" aria-label="${hidden?t("Hiện số liệu"):t("Ẩn số liệu")}" title="${hidden?t("Hiện số liệu"):t("Ẩn số liệu")}">${icon(hidden?'hidden':'eye')}</button>
        <button class="data-menu" aria-label="${language==='en'?'Settings':'Cài đặt'}" data-action="data">${icon('settings',17)}<span>${language==='en'?'Settings':'Cài đặt'}</span>${icon('down',15)}</button>
      </div></div>`
  }
  function heading({page,month,snapshot,data,goalYear=month.slice(0,4)}){
    const label=snapshot&&month<PFM.now?t("Sửa số dư"):t("Cập nhật tài sản")
    const edit=page==='history'?data.snapshots.length>0:page!=='goals'&&snapshot
    return `<div class="heading"><h1>${pageTitles[page]}</h1>
      <div class="toolbar">
      ${page==='goals'?`<div class="stepper annual">
        <button data-action="changeYear" data-key="-1" aria-label="${t('Năm trước')}" ${goalYear==='1900'?'disabled':''}>${icon('chevron-left',17)}</button>
        <strong aria-live="polite">${goalYear}</strong>
        <button data-action="changeYear" data-key="1" aria-label="${t('Năm sau')}" ${goalYear==='9999'?'disabled':''}>${icon('chevron-right',17)}</button>
      </div>`:page==='history'?'':`<div class="stepper">
        <button data-action="jump" data-key="-1" aria-label="${t("Tháng trước")}" ${month==='1900-01'?'disabled':''}>${icon('chevron-left',17)}</button>
        <button data-action="month">${monthText(month)}${icon('down',15)}</button>
        <button data-action="jump" data-key="1" aria-label="${t("Tháng sau")}" ${month==='9999-12'?'disabled':''}>${icon('chevron-right',17)}</button>
      </div>`}
      ${edit?`<button class="btn primary" data-action="edit">${icon(snapshot?'pen':'plus',16)}${label}</button>`:''}
      </div></div>`
  }
  // Small landscape drawn along the edge of the annual goal.
  function hills(){
    const pine=(x,y,h)=>`<path transform="translate(${x} ${y}) scale(${h/40})" d="M-1 0v-6h-9l5-8h-3l5-9h-3l6-17 6 17H3l5 9H5l5 8H1v6Z"/>`
    const trees=(start,end,base,slope,seed)=>Array.from({length:end-start},(_,j)=>{
      const x=(j+start)*4, y=base-(x-start*4)*slope+Math.sin(x*.15)*2
      return pine(x,y,9+Math.abs(Math.cos(j*47+seed))*16)
    }).join('')
    return `<svg class="landscape" viewBox="0 0 245 184" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <circle cx="181" cy="67" r="29" fill="#f7c576"/>
      <g stroke="#608377" fill="none" stroke-linecap="round" stroke-width="1.2"><path d="M116 51q4 0 6 4 2-4 6-4M134 41q3 0 5 3 1-3 4-3M137 63q3 0 4 3 2-3 4-3"/></g>
      <path fill="#cadfce" d="M12 184L94 120 115 116 155 80 169 87 194 70 207 82 226 69 246 61V185Z"/>
      <path fill="#99c5ae" d="M12 184L98 138 127 125 163 96 177 100 209 71 226 80 245 66V185Z"/>
      <path d="M209 72V44" stroke="#174b40" stroke-width="1.8"/><path d="M210 44Q221 48 230 44L226 51 230 57Q220 61 210 57Z" fill="#df7043"/>
      <path fill="#6aa78e" d="M5 184Q63 145 104 149T162 128L188 114 208 101 226 95 246 90V185Z"/>
      <path fill="#428775" d="M67 184Q104 176 134 154T186 134Q224 125 246 105V185Z"/>
      <g fill="#2d7160">${trees(39,63,155,.37,3)}<path d="M85 185Q116 155 163 149T245 113V185Z"/></g>
      <g fill="#175443">${trees(47,63,174,.48,6)}${pine(221,161,48)}${pine(242,161,67)}
        <path d="M106 185Q162 178 191 166T245 141V185Z"/></g>
      <g fill="#103f35">${pine(207,190,41)}${pine(225,191,31)}${pine(238,189,51)}<path d="M159 185L245 164V185Z"/></g>
    </svg>`
  }
  const sumText=(v,hidden)=>hidden?'••••••':money(v)
  function movement(value,before,debt=false){
    const {amount,percent}=change(value,before)
    if(amount===0)return `<span>${t("Không đổi")}</span>`
    return `<strong class="${(amount>0)!==debt?'gain':'loss'}">${amount>0?'+':'−'}${money(Math.abs(amount))}${percent==null?'':` <span>(${pct(Math.abs(percent))})</span>`}</strong>`
  }
  function summary({data,snapshot,month,hidden}){
    const prev=previous(data,month), curr=totals(snapshot),last=totals(prev)
    const year=month.slice(0,4), goal=data.goals[year], ratio=progress(curr.net,goal)
    const period=prev?.month.split('-').reverse().join('/')
    const goalLabel=goal&&snapshot?curr.net===goal?t("Đã đạt mục tiêu"):(curr.net>goal?(t("Vượt")+" "):(t("Còn thiếu")+" "))+compact(Math.abs(goal-curr.net)).replace(/ tr$/,' triệu').replace(/ N$/,' nghìn')+' ₫':''
    const detail=(key,label)=>`<div class="ledger-row">
      <span>${label}</span><div><strong>${sumText(curr[key],hidden)}</strong>
      ${!hidden&&prev&&snapshot?movement(curr[key],last[key],key==='debt'):''}</div>
    </div>`
    return `<div class="statement">
      <div class="panel ledger">
        <div class="networth">
          <div class="ledger-title">${t("Tài sản ròng")}</div>
          <strong class="sum ${money(curr.net).length>16?'wide':''}">${sumText(curr.net,hidden)}</strong>
          <div class="change-line">${hidden?t("Đã ẩn số liệu"):!snapshot?t("Chưa cập nhật"):!prev?t("Tháng đầu tiên được ghi nhận"):`${movement(curr.net,last.net)}<span>${t("so với {0}", period)}</span>`}</div>
        </div>
        <div class="ledger-side">${detail('assets',t("Tổng tài sản"))}${detail('debt',t("Nợ phải trả"))}</div>
      </div>
      <section class="panel milestone">
        ${hills()}
        ${goal?`<button class="ledger-title" data-action="goal">${t("Mục tiêu {0} {1}", year, icon('pen',14))}</button>`:`<h2 class="ledger-title">${t("Mục tiêu {0}", year)}</h2>`}
        ${!goal?`<button class="link" data-action="goal">${t("Đặt mục tiêu năm")} `+icon('arrow',16)+'</button>':hidden?'<strong>••••••</strong>':`
          <a href="#goals" title="${t("Xem tiến độ mục tiêu")}"><strong>${pct(ratio)}</strong> <span>${t("của {0} ₫", compact(goal))}</span></a>
          <div class="bar"><i style="width:${Math.max(0,Math.min(100,ratio))}%"></i></div>
          <span class="remaining" title="${money(Math.abs(goal-curr.net))}">${goalLabel}</span>`}
      </section>
    </div>`
  }
  function empty({data,month,guest}){
    if(!data.snapshots.length)return `<section class="panel welcome">
      ${hills()}
      <h2>${t("Bắt đầu theo dõi tài sản")}</h2>
      <p>${t("Nhập số dư tiền mặt, tài khoản ngân hàng hoặc khoản nợ. Finora sẽ tính tài sản ròng và theo dõi thay đổi qua từng tháng.")}</p>
      <div class="welcome-actions">
        <button class="btn primary" data-action="edit">${t("{0} Thêm tài sản đầu tiên", icon('plus',18))}</button>
        ${guest&&!data.demo?`<button class="btn" data-action="sample">${t("{0} Xem dữ liệu mẫu", icon('layers',17))}</button>`:''}
        <button class="link" data-action="pickImport">${t("{0} Nhập tệp sao lưu", icon('upload',17))}</button>
      </div>
    </section>`
    const prev=previous(data,month)
    return `<section class="panel empty"><h2>${t("{0} chưa có số dư", monthText(month))}</h2>
    <p>${prev?t("Bạn có thể dùng lại các khoản từ tháng {0} và chỉ sửa những số dư đã thay đổi.", prev.month.split('-').reverse().join('/')):t("Thêm tiền mặt, tài khoản ngân hàng, khoản đầu tư hoặc khoản nợ đầu tiên.")}</p>
    <button class="btn primary" data-action="edit">${icon('plus',17)}${prev?t("Dùng lại danh sách cũ"):t("Thêm khoản đầu tiên")}</button>
    <button class="btn" data-action="open" data-key="${data.snapshots.at(-1).month}">${t("Về tháng đã lưu gần nhất")}</button></section>`
  }
  globalThis.Overview={hills,homeLink,header,heading,summary,empty}
})()
