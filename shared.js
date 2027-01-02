(() => {
  const {t,locale,language} = globalThis.FinoraLocale ?? require('./locale.js')
  const paths = {
    grid:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
    wallet:'<path d="M20 9V7a1 1 0 0 0-1-1H5a2 2 0 0 1 0-4h12v4M3 4v15a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-4"/><rect x="14" y="10" width="8" height="6" rx="2"/><path d="M17 13h.1"/>',
    history:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v6l3 2"/>',
    target:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="1.6"/>',
    database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    settings:'<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 3v6m8 0v6m-6 0v6"/>',
    eye:'<path d="M2 12Q12-4 22 12 12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    hidden:'<path d="M3 3l18 18M9 5c5-2 10 1 13 7l-2 3M6 6l-4 6q7 11 16 5M10 10a3 3 0 0 0 4 4"/>',
    'chevron-left':'<path d="M15 6l-6 6 6 6"/>','chevron-right':'<path d="M9 6l6 6-6 6"/>',
    down:'<path d="M6 9l6 6 6-6"/>',plus:'<path d="M5 12h14M12 5v14"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    layers:'<path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
    card:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20M6 15h4"/>',
    pen:'<path d="M15 5l4 4M4 15L16 3q2-2 5 1 1 2 0 3L9 19l-6 2z"/>',
    rise:'<path d="M4 18L18 4M6 4h12v12"/>',fall:'<path d="M4 6l14 14M6 20h12V8"/>',
    arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',
    bank:'<path d="M2 9l10-6 10 6H2zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20"/>',
    cash:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.1m11.8 0h.1"/>',
    stock:'<path d="M3 19v-4m6 4v-7m6 7v-3m6 3V9M3 10l6-5 5 5 7-7m-6 0h6v6"/>',
    gold:'<path d="M10 4h4l2 6H8zM5 13h4l2 6H3zm10 0h4l2 6h-8z"/>',
    fund:'<path d="M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8z"/>',
    loan:'<circle cx="14" cy="6" r="3.5"/><path d="M2 13h5l5 2h3a2 2 0 0 1 0 4h-5m7-3 3-2q3-1 2 2l-6 5H9l-5-2H2"/>',
    home:'<path d="M2 11l10-9 10 9m-18-2v12h6v-7h4v7h6V9"/>',
    x:'<path d="M6 6l12 12M18 6 6 18"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    check:'<path d="M4 12l5 5L20 6"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6"/>',
    upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 15v6h16v-6"/>',
    lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
  }
  function icon(name,size=20){
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`
  }
  const categories = {
    bank:{label:t("Ngân hàng"),icon:'bank',color:'#6848ef'},
    stock:{label:t("Cổ phiếu"),icon:'stock',color:'#3897f8'},
    gold:{label:t("Vàng"),icon:'gold',color:'#ffb339'},
    fund:{label:t("Chứng chỉ quỹ"),icon:'fund',color:'#1bc2a1'},
    cash:{label:t("Tiền mặt"),icon:'cash',color:'#f579a8'},
    loan:{label:'Cho vay',icon:'loan',color:'#99a5bb'},
    property:{label:t("Bất động sản"),icon:'home',color:'#af78ff'},
    other:{label:t("Khác"),icon:'layers',color:'#238298'},
    debt:{label:t("Nợ phải trả"),icon:'card',color:'#f05a71'}
  }
  const escape = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const number = n => n.toLocaleString(locale,{maximumFractionDigits:2})
  const money = n => number(n)+' ₫'
  function compact(n,precision=2){
    const scales = language==='en' ? [[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']]
      : [[1e12,' nghìn tỷ'],[1e9,' tỷ'],[1e6,' tr'],[1e3,' N']]
    const [div,unit] = scales.find(([d])=>Math.abs(n)>=d) || [1,'']
    return (n/div).toLocaleString(locale,{maximumFractionDigits:precision})+unit
  }
  const pct = n => n==null?'—':n.toLocaleString(locale,{maximumFractionDigits:1})+'%'
  const englishMonth = new Intl.DateTimeFormat('en-US',{month:'short',year:'numeric',timeZone:'UTC'})
  const monthText = m => language==='en' ? englishMonth.format(new Date(m+'-01T00:00:00Z'))
    : `Tháng ${Number(m.slice(5))}/${m.slice(0,4)}`
  const today = new Date()
  const now = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`
  function sample(){
    const start='2024-01'
    const end=now
    const monthCount=(Number(end.slice(0,4))-2024)*12+Number(end.slice(5))-1
    const valuesAt=month=>{
      const index=(Number(month.slice(0,4))-2024)*12+Number(month.slice(5))-1
      const variation=[0,4,-3,6,-2,5,-4,7,-1,4,-2,5][index%12]
      const goldVariation=[0,2,-1,3,-2,1,0,2,-1,3,-2,1][index%12]
      const debt=Math.max(150,465-Math.floor(index*5.2)+Math.round(Math.sin(index*.7)*9))
      return {
        bank:155+Math.round(index*13.7)+variation,
        stock:78+Math.round(index*8.2)+[0,8,-6,10,4,-5,13,7,-3,11,6,16][index%12],
        gold:46+Math.round(index*5.4)+goldVariation,
        fund:31+Math.round(index*4.1)+[0,2,-1,4,-2,3,0,3,-1,4,-2,2][index%12],
        cash:80+Math.round(index*3.2)+[0,4,1,-2,3,0,2,-1,4,1,-2,3][index%12],
        loan:108-Math.min(30,Math.floor(index*.9)),
        debt
      }
    }
    const snapshots=Array.from({length:monthCount+1},(_,i)=>{
      const month=Model.shiftMonth(start,i)
      const values=valuesAt(month)
      const items=[]
      const add=(id,name,category,value)=>items.push({id,name,category,value:value*1e6})
      add('save',t("Tiết kiệm Vietcombank"),'bank',values.bank-80)
      add('acc',t("Tài khoản Techcombank"),'bank',80)
      const hpg = Math.round(values.stock * .6)
      const vic = values.stock - hpg
      add('hpg','HPG','stock',hpg)
      items.at(-1).pricing={quantity:'1000',unit:'share',unitPrice:hpg*1000}
      add('vic','VIC','stock',vic)
      items.at(-1).pricing={quantity:'1000',unit:'share',unitPrice:vic*1000}
      add('gold',t("Vàng tích lũy"),'gold',values.gold)
      items.at(-1).pricing={quantity:'20',unit:'chi',unitPrice:values.gold*50000}
      add('fund',t("Quỹ đầu tư"),'fund',values.fund)
      add('cash',t("Tiền mặt"),'cash',values.cash)
      add('loan',t("Khoản cho vay cá nhân"),'loan',values.loan)
      add('debt',t("Vay ngân hàng"),'debt',values.debt)
      return {month,items}
    })
    const goals={}
    for(let year=2024;year<=Number(now.slice(0,4));year++){
      const snapshot=snapshots.findLast(item=>item.month.startsWith(String(year)))
      if(snapshot)goals[year]=Math.round(Model.totals(snapshot).net*(year===Number(now.slice(0,4))?1.2:1.08))
    }
    return {version:1,demo:true,snapshots,goals}
  }
  globalThis.PFM={icon,categories,escape,number,money,compact,pct,monthText,now,sample}
})()
