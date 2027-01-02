(() => {
  const {t,language} = globalThis.FinoraLocale ?? require('./locale.js')
  const {icon,money,compact,monthText,pct,escape,categories} = PFM
  // Cubic segments flatten at local extrema, preserving the range of each pair.
  function path(points){
    return points.map(([x,y],i)=>{
      if(!i) return `M${x} ${y}`
      const [px,py]=points[i-1], step=(x-px)/3
      const slope=j=>{
        const a=points[j][1]-points[j-1]?.[1], b=points[j+1]?.[1]-points[j][1]
        if(!j) return b
        if(j===points.length-1) return a
        return a*b>0?2*a*b/(a+b):0
      }
      return `C${px+step} ${py+slope(i-1)/3} ${x-step} ${y-slope(i)/3} ${x} ${y}`
    }).join(' ')
  }
  function segments(values,x,y){
    const lines=[]
    values.forEach((v,i)=>{
      if(v==null) return
      if(values[i-1]==null) lines.push([])
      lines.at(-1).push([x(i),y(v)])
    })
    return lines
  }
  function spark(values,color){
    const valid=values.filter(n=>n!=null)
    if(valid.length<2) return '—'
    const low=Math.min(...valid), high=Math.max(...valid)
    const lines=segments(values,i=>i*100/(values.length-1),v=>low===high?16:28-(v-low)*24/(high-low))
    return `<svg class="spark" aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none">${lines.map(line=>`<path d="${path(line)}" fill="none" stroke="${color}" stroke-linecap="round" stroke-width="2.2" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`
  }
  function scale(values){
    let low=Math.min(...values), high=Math.max(...values)
    if(high===low){
      const pad=Math.max(2,Math.abs(high)*.2)
      low-=pad
      high+=pad
    }
    const base=10**Math.floor(Math.log10((high-low)/4))
    const step=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(n=>n*base).find(n=>n*4>=high-low) || 10*base
    const min=Math.floor(low/step)*step
    const count=Math.max(4, Math.ceil((high-min)/step))
    const max=min+step*count
    return {ticks:Array.from({length:count+1},(_,i)=>max-i*step), y:v=>(max-v)/(max-min)*100}
  }
  function rangePicker(id,count,label){
    return `<label class="picker"><select id="${id}" aria-label="${label}">${[3,6,12].map(n=>`<option value="${n}" ${n===count?'selected':''}>${t("{0} tháng", n)}</option>`).join('')}</select>${icon('down',15)}</label>`
  }
  function linePlot({series,values,goal,plan=[],comparison,title,hidden,color='#008360',gradient='fade'}){
    const count=series.length
    const valid=values.filter(n=>n!=null)
    if(!valid.length || hidden) return `<div class="placeholder">${hidden?t("Đã ẩn số liệu"):t("Chưa có dữ liệu trong khoảng này")}</div>`
    if(valid.length===1&&!plan.length)return `<div class="placeholder single-period"><div>${monthText(series[values.indexOf(valid[0])].month)}
      <strong>${money(valid[0])}</strong>${t("Cập nhật thêm một tháng để xem xu hướng.")}</div></div>`
    const {ticks,y}=scale([...valid,...plan.filter(v=>v!=null),...(goal?[goal]:[])])
    const x=i=>i*100/(count-1)
    const lines=segments(values,i=>x(i)*6,y)
    let tickLabels=ticks.map(v=>compact(v,3))
    if(new Set(tickLabels).size!==ticks.length) tickLabels=ticks.map(v=>PFM.number(v))
    const crossesYear=series[0].month.slice(0,4)!==series.at(-1).month.slice(0,4)
    const labels=series.map((s,i)=>{
      const [year,month]=s.month.split('-')
      const label=language==='en'?new Date(+year,+month-1,1).toLocaleString('en',{month:'short'}):'T'+Number(month)
      const minor=count>6 && i!==count-1 && (i%2===1 || i===count-2)
      const showYear=crossesYear && (i===0 || i===count-1)
      return `<span class="xlabel ${minor?'minor':''}" style="left:${x(i)}%">${label}${showYear?' <small>'+year+'</small>':''}</span>`
    }).join('')
    return `<div class="plot" style="--curve:${color};--label:${Math.max(43,Math.max(...tickLabels.map(s=>s.length))*7+8)}px">
      ${ticks.map((v,i)=>`<div class="grid-line" style="top:${y(v)}%"><span>${tickLabels[i]}</span></div>`).join('')}
      ${goal?`<div class="goal-line" style="top:${y(goal)}%" title="${t("Mục tiêu {0}", money(goal))}"></div>`:''}
      <svg class="area" viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="${gradient}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".27"/><stop offset="100%" stop-color="${color}" stop-opacity=".015"/></linearGradient></defs>
        ${lines.map(line=>`<path d="${path(line)} L${line.at(-1)[0]} 100 H${line[0][0]}Z" fill="url(#${gradient})"/><path d="${path(line)}" stroke="${color}" stroke-width="3" fill="none" vector-effect="non-scaling-stroke"/>`).join('')}
        ${plan.length?`<polyline points="${plan.map((v,i)=>v==null?'':`${x(i)*6},${y(v)}`).filter(Boolean).join(' ')}" fill="none" stroke="#5269a5" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`:''}
      </svg>
      ${labels}
      ${series.map((s,i)=>{
        const v=values[i], value=v==null?t("Chưa cập nhật"):money(v)
        return `<button class="hit ${i===count-1?'last':''}" ${comparison?`data-plan-summary="${escape(comparison(i))}"`:''} style="left:${x(i)}%;--pos:${v==null?50:y(v)}%;width:${90/count}%" aria-label="${monthText(s.month)}, ${title}, ${value}">
          ${v!=null?'<i></i>':''}
          <span class="tip ${i<count*.3?'start':i>=count*.7?'end':''}">${monthText(s.month)}<strong>${value}</strong></span>
        </button>`
      }).join('')}
    </div>`
  }
  function trend({data,month,count,hidden,metric='net',page,goalYear}){
    const metrics={net:t("Tài sản ròng"),assets:t("Tổng tài sản"),debt:t("Nợ phải trả")}
    const year=page==='goals'&&goalYear?goalYear:month.slice(0,4)
    const yearSeries=Model.series(data,year+'-12',12)
    const startIndex=Math.max(0,Number(month.slice(5))-count)
    const series=page==='goals'?yearSeries:yearSeries.slice(startIndex,startIndex+count)
    const values=series.map(s=>page==='goals'||s.month<=month?s[metric]:null)
    const goal=metric==='net' && data.goals[year]
    const first=yearSeries.findIndex(s=>s.net!=null&&(page==='goals'||s.month<=month))
    const december=data.snapshots.find(s=>s.month===`${Number(year)-1}-12`)
    const start=december?-1:first
    const baseline=december?Model.totals(december).net:yearSeries[first]?.net
    const planned=goal&&first>=0&&start<11?series.map(({month})=>{
      const i=Number(month.slice(5))-1
      return month.slice(0,4)!==year||i<start?null:Math.round(baseline+(goal-baseline)*(i-start)/(11-start))
    }):[]
    const plan=planned.some(v=>v!=null)?planned:[]
    const latest=values.findLastIndex((v,i)=>v!=null&&plan[i]!=null)
    const en=language==='en'
    const comparison=i=>{
      const date=monthText(series[i].month)
      if(values[i]==null||plan[i]==null)return `${date} · ${en?'No data to compare':'Chưa có dữ liệu để so sánh'}`
      const gap=values[i]-plan[i]
      if(gap===0)return `${date} · ${en?'On plan':'Đúng kế hoạch'}`
      const label=gap>0?(en?'Ahead of plan by':'Vượt kế hoạch'):(en?'Behind plan by':'Chậm hơn kế hoạch')
      return `${date} · ${label} ${money(Math.abs(gap))}`
    }
    return `<section class="panel trend"><div class="panel-head"><h2>${t("Biến động tài sản")}</h2>
      ${page==='goals'?'':`<div class="period" role="group" aria-label="${t("Khoảng thời gian")}">${[3,6,12].map(n=>`<button data-action="duration" data-key="${n}" aria-pressed="${n===count}" aria-label="${t("{0} tháng", n)}">${n}${language==='en'?'M':'T'}</button>`).join('')}</div>`}</div>
      <div class="legend">
      ${page==='goals'?`<span class="metric"><i></i>${t("Tài sản ròng")}</span>`:
        `<label class="metric"><i></i><select id="metric" aria-label="${t("Chỉ số biểu đồ")}">${Object.entries(metrics).map(([k,n])=>`<option value="${k}" ${metric===k?'selected':''}>${n}</option>`).join('')}</select>${icon('down',14)}</label>`}
      ${goal?`<span><b></b>${t("Mục tiêu{0}", hidden?'':' '+compact(goal)+' ₫')}</span>`:''}
      ${plan.length&&!hidden?`<span><b style="border-color:#5269a5"></b>${en?'Plan':'Kế hoạch'}</span>`:''}</div>
      ${linePlot({series,values,goal,plan,comparison:latest>=0?comparison:null,title:metrics[metric],hidden})}
      ${latest>=0&&!hidden?`<p data-plan-status>${comparison(latest)}</p>`:''}</section>`
  }
  const dot = color=>`<i class="dot" style="background:${color}"></i>`
  function allocation({snapshot,hidden}){
    const assets=Model.totals(snapshot).assets
    const entries=Object.entries(Model.group(snapshot)).filter(([k,v])=>k!=='debt'&&v>0).sort((a,b)=>b[1]-a[1])
    let offset=0
    const rings=entries.map(([k,v])=>{
      const n=v/assets*100,gap=entries.length===1?0:Math.min(n*.3,.56)
      const ring=`<circle cx="100" cy="100" r="83" fill="none" stroke="${categories[k].color}" stroke-width="28" pathLength="100" stroke-dasharray="${n-gap} ${100-n+gap}" stroke-dashoffset="${-offset-gap/2}" transform="rotate(-90 100 100)"><title>${escape(categories[k].label)} · ${money(v)}</title></circle>`
      offset+=n
      return ring
    }).join('')
    return `<section class="panel allocation">
      <div class="panel-head"><h2>${t("Phân bổ tài sản")}<button class="icon-btn" data-action="explain" aria-label="${t("Cách tính phân bổ")}">${icon('info',16)}</button></h2><button class="link" data-action="monthly">${t("Theo tháng {0}", icon('down',15))}</button></div>
      ${hidden||!assets?`<div class="placeholder">${hidden?t("Đã ẩn số liệu"):t("Chưa có tài sản để phân bổ")}</div>`:
        `<div class="distribution">
          <div class="donut"><svg viewBox="0 0 200 200">${rings}</svg><div><span>${t("Tổng tài sản")}</span><strong title="${money(assets)}">${compact(assets)} ₫</strong></div></div>
          <div class="breakdown">${entries.map(([k,v])=>`<button data-action="groupChart" data-key="${k}" title="${t("{0} · Xem biến động", money(v))}">${dot(categories[k].color)}<span>${categories[k].label}</span><strong>${pct(v/assets*100)}</strong></button>`).join('')}</div>
        </div>`}
    </section>`
  }
  function monthly({data,month,hidden,allocationCount=12,byValue=false,selectedMonth=month}){
    const header=`<div class="panel-head"><h2>${t("Phân bổ tài sản theo tháng")}</h2>
      <div class="monthly-tools"><div class="switch" role="group" aria-label="${t("Đơn vị phân bổ")}">
        <button data-action="units" data-key="share" aria-pressed="${!byValue}">${t("Tỷ trọng")}</button>
        <button data-action="units" data-key="value" aria-pressed="${byValue}">${t("Giá trị")}</button>
      </div>${rangePicker('allocation-range',allocationCount,t("Thời gian phân bổ"))}</div></div>`
    if(hidden) return `<section class="panel monthly">${header}<div class="placeholder">${t("Đã ẩn số liệu")}</div></section>`
    const series=Model.groupSeries(data,month,allocationCount)
    const keys=Object.keys(categories).filter(k=>k!=='debt'&&series.some(s=>s.groups?.[k]>0))
    const active=series.some(s=>s.month===selectedMonth)?selectedMonth:month
    const peak=Math.max(0,...series.map(s=>s.assets||0))
    const unit=10**Math.floor(Math.log10(peak||1))
    const limit=byValue?Math.max(4,Math.ceil(peak/unit*2)*unit/2):100
    const ticks=[0,25,50,75,100].map(n=>`<div class="grid-line" style="top:${100-n}%"><span>${byValue?compact(n*limit/100,3):n+'%'}</span></div>`).join('')
    const bars=series.map(s=>{
      const label=s.assets==null?t("Chưa cập nhật"):money(s.assets)
      const stack=s.assets?keys.map(k=>{
        const value=s.groups[k], height=value/(byValue?limit:s.assets)*100
        return value?`<i style="height:${height}%;background:${categories[k].color}"></i>`:''
      }).join(''):`<span class="bar-zero">${s.assets===null?'–':'0'}</span>`
      return `<button class="stack-column" data-month="${s.month}" aria-pressed="${s.month===active}" aria-label="${monthText(s.month)}, ${label}">
        <span class="stack">${stack}</span><span class="stack-label">${language==='en'?'':'T'}${+s.month.slice(-2)}</span></button>`
    }).join('')
    const panels=series.map(s=>`<div data-breakdown="${s.month}" ${s.month===active?'':'hidden'}>
      <div class="month-total"><span>${monthText(s.month)}</span><strong>${s.assets==null?t("Chưa cập nhật"):money(s.assets)}</strong></div>
      ${keys.map(k=>`<div class="month-item">${dot(categories[k].color)}<span>${categories[k].label}</span>
        <span>${s.groups?money(s.groups[k]):'—'}</span><strong>${s.assets?pct(s.groups[k]/s.assets*100):'—'}</strong></div>`).join('')}
      ${!keys.length?`<div class="placeholder">${t("Chưa có tài sản để phân bổ")}</div>`:''}
    </div>`).join('')
    return `<section class="panel monthly">${header}
      <div class="monthly-content">
        <div class="stack-plot ${byValue?'currency':''}">${ticks}<div class="columns">${bars}</div></div>
        <div class="month-facts" aria-live="polite">${panels}</div>
      </div></section>`
  }
  function categoryTrend({data,month,hidden},key,count){
    const {label,color}=categories[key]
    const series=Model.groupSeries(data,month,count)
    const values=series.map(s=>s.groups?.[key]??null)
    const current=values.at(-1), prior=Model.previous(data,month)
    let diff=t("Chưa có kỳ trước")
    if(prior && current!==null){
      const change=current-Model.group(prior)[key]
      const period=prior.month.split('-').reverse().join('/')
      diff=t("{0} so với tháng {1}", change===0?t("Không đổi"):(change>0?(t("Tăng")+" "):(t("Giảm")+" "))+money(Math.abs(change)), period)
    }
    return `<div class="group-trend">
      <div class="group-summary"><div><span>${monthText(month)}</span>
        <strong class="balance">${hidden?'••••••':current==null?t("Chưa cập nhật"):money(current)}</strong></div>
        ${rangePicker('group-range',count,t("Thời gian biến động nhóm"))}</div>
      ${hidden?'':`<div class="group-diff">${diff}</div>`}
      ${linePlot({series,values,title:label,hidden,color,gradient:'group-fade'})}
      <div class="group-footer"><button class="link" data-action="category" data-key="${key}">${t("Xem các khoản trong nhóm {0}", icon('arrow',17))}</button></div>
    </div>`
  }
  globalThis.Charts={trend,allocation,spark,monthly,categoryTrend}
})()
