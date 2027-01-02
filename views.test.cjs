const test = require('node:test')
const assert = require('node:assert/strict')
for(const name of ['model','storage','shared','charts','overview','views'])require('./'+name)
const demo = StoragePFM.validate(PFM.sample())
const blank = {version:1, demo:false, snapshots:[], goals:{}}
const balance=(month,value)=>({month,items:[{id:'1',name:'Test',category:value<0?'debt':'cash',value:Math.abs(value)}]})
function ctx(data,options={}){
  return {month:PFM.now,snapshot:data.snapshots.at(-1),count:12,data,...options}
}
test('demo sums and both export formats agree',()=>{
  assert.equal(demo.snapshots.length,37)
  assert.deepEqual(
    demo.snapshots.filter(snapshot=>snapshot.month.startsWith('2024-')).map(snapshot=>snapshot.month),
    Array.from({length:12},(_,index)=>`2024-${String(index+1).padStart(2,'0')}`)
  )
  assert.deepEqual(
    demo.snapshots.filter(snapshot=>snapshot.month.startsWith('2025-')).map(snapshot=>snapshot.month),
    Array.from({length:12},(_,index)=>`2025-${String(index+1).padStart(2,'0')}`)
  )
  const s=demo.snapshots.at(-1)
  assert.deepEqual(Model.totals(s),{net:1434000000,assets:1713000000,debt:279000000})
  assert.equal(demo.snapshots.at(-1).month,PFM.now)
  assert.deepEqual(StoragePFM.fromCSV(StoragePFM.toCSV(demo)),demo)
  assert.deepEqual(StoragePFM.fromJSON(StoragePFM.toJSON(demo)),demo)
})
test('all pages support blank data, sample data and privacy mode',()=>{
  for(const page of Object.keys(Views.pages)){
    for(const data of [blank,demo]){
      const visible=Views[page](ctx(data,{page}))
      const hidden=Views[page](ctx(data,{page,hidden:true}))
      assert.doesNotMatch(visible,/undefined|NaN|Infinity/)
      assert.doesNotMatch(hidden,/1\.480\.000\.000|1\.680\.000\.000|1\.800\.000\.000/)
    }
  }
})
test('negative net, zero assets and untrusted item names render safely',()=>{
  const item={name:'<img src=x onerror="alert(1)">',category:'debt',value:55,id:'1'}
  const data={...blank,snapshots:[{month:PFM.now,items:[item]}]}
  const list=Views.assets(ctx(data))
  assert.match(list,/&lt;img/)
  assert.doesNotMatch(list,/<img/)
  const home=Views.overview(ctx(data))
  assert.doesNotMatch(home,/NaN|Infinity/)
  assert.match(home,/-55 ₫/)
})
test('empty profiles show a single entry point to create data, with a guest-only sample',()=>{
  for(const page of ['overview','assets','history']){
    const render=(guest,data=blank)=>{
      const options=ctx(data,{page,guest})
      return Views.heading(options)+Views[page](options)
    }
    const guest=render(true)
    assert.equal(guest.match(/data-action="edit"/g).length,1)
    assert.match(guest,/data-action="pickImport"/)
    assert.match(guest,/data-action="sample"/)
    assert.doesNotMatch(render(false),/data-action="sample"/)
    assert.doesNotMatch(render(true,{...blank,demo:true}),/data-action="sample"/)
  }
})
test('a goal met exactly has no zero surplus and respects privacy',()=>{
  const data={...demo,goals:{[PFM.now.slice(0,4)]:Model.totals(demo.snapshots.at(-1)).net}}
  const page=Views.goals(ctx(data,{page:'goals'}))
  assert.match(page,/Đã đạt mục tiêu/)
  assert.doesNotMatch(page,/Vượt mục tiêu|Còn thiếu/)
  assert.doesNotMatch(Views.goals(ctx(data,{page:'goals',hidden:true})),/Đã đạt mục tiêu/)
})
test('overview explains net worth, keeps details open and identifies a gap',()=>{
  const data={...blank,snapshots:[balance('2026-03',25)]}
  const single=Views.overview(ctx(data,{month:'2026-03'}))
  assert.match(single,/Tổng tài sản − Nợ phải trả/)
  assert.match(single,/<details class="report-details" open>/)
  assert.match(single,/Cập nhật thêm một tháng để xem xu hướng/)
  data.snapshots.push(balance('2026-07',70))
  for(const page of ['overview','assets']){
    assert.match(Views[page](ctx(data,{month:'2026-07'})),/so với 03\/2026/)
  }
})
test('annual history distinguishes within-year changes from the previous saved month',()=>{
  const data={...blank,snapshots:[balance('2024-08',110),balance('2025-02',50),balance('2025-10',80)]}
  const page=Views.history(ctx(data))
  assert.match(page,/2025 · 2 tháng đã lưu[\s\S]*so với 02\/2025 <strong>\+30 ₫[\s\S]*2024 · 1 tháng đã lưu/)
  assert.match(page,/so với 08\/2024/)
  assert.match(page,/<details class="month-actions"[^>]*><summary[^>]*>Thao tác<\/summary>\s*<button data-action="edit" data-key="2025-10"[^]*?data-action="delete" data-key="2025-10"/)
  assert.doesNotMatch(Views.history(ctx(data,{hidden:true})),/₫|%/)
})
test('goal pace rounds up whole VND from the latest saved month of the selected year',()=>{
  const render=(last,hidden=false)=>{
    const snapshots=last?[balance('2025-01',100),last,balance('2026-01',2000)]:[]
    return Views.goals(ctx({...blank,snapshots,goals:{2025:1000}},{page:'goals',goalYear:'2025',hidden}))
  }
  assert.match(render(balance('2025-09',-3)),/3 tháng còn lại<\/span><strong>335 ₫/)
  assert.match(render(balance('2025-11',300)),/1 tháng còn lại<\/span><strong>700 ₫/)
  assert.match(render(balance('2025-12',100)),/Tháng 12 là kỳ cuối/)
  for(const html of [render(),render(balance('2025-12',100)),render(balance('2025-09',1010)),render(balance('2025-09',1000)),render(balance('2025-09',-3),true)]){
    assert.doesNotMatch(html,/goal-pace|NaN|Infinity/)
  }
})
test('overview uses the displayed month for its target even after browsing other goal years',()=>{
  const graph=Charts.trend(ctx(demo,{page:'overview',month:'2025-02',goalYear:'2024'}))
  assert.ok(graph.includes('Mục tiêu '+PFM.compact(demo.goals['2025'])+' ₫'))
  assert.match(graph,/<small>2024<\/small>/)
  assert.match(graph,/<small>2025<\/small>/)
})
test('selecting an annual goal shows that calendar year on the chart and its saved progress',()=>{
  const page=Views.goals({...ctx(demo,{page:'goals'}),goalYear:'2024'})
  assert.doesNotMatch(page,/data-action="duration"/)
  assert.match(page,/data-key="2024" aria-pressed="true"/)
  assert.match(page,/data-key="2025" aria-pressed="false"/)
  assert.ok(page.includes('Mục tiêu '+PFM.compact(demo.goals['2024'])+' ₫'))
  assert.match(page,/Tháng 12\/2024/)
  assert.match(page,/data-key="2024"[^>]*aria-pressed="true"/)
  assert.doesNotMatch(page,/data-key="2024"[^>]*aria-pressed="false"/)
})
test('missing months break the graph and chart selectors are distinct',()=>{
  const data={...demo,snapshots:demo.snapshots.slice(-12).filter((s,i)=>i!==8)}
  const graph=Charts.trend(ctx(data))
  assert.equal(graph.split('fill="url(#fade)"').length-1,2)
  assert.match(graph,/Chưa cập nhật/)
  assert.match(graph,/id="metric"/)
  assert.doesNotMatch(Charts.trend(ctx(data,{page:'goals'})),/id="metric"/)
})
test('monthly totals exclude debt and distinguish absent months, zero and missing groups',()=>{
  const data={...blank,snapshots:[
    {month:'2025-12',items:[{category:'bank',value:100},{category:'bank',value:30},{category:'debt',value:20}]},
    {month:'2026-02',items:[{category:'debt',value:40}]}
  ]}
  const series=Model.groupSeries(data,'2026-02',3)
  assert.deepEqual(series.map(s=>s.assets),[130,null,0])
  assert.deepEqual(series.map(s=>s.groups?.bank),[130,undefined,0])
  const chart=Charts.monthly({...ctx(data),month:'2026-02',allocationCount:3})
  assert.match(chart,/Tháng 1\/2026, Chưa cập nhật/)
  assert.match(chart,/Tháng 2\/2026, 0 ₫/)
  assert.match(chart,/Ngân hàng/)
  assert.doesNotMatch(chart,/Nợ phải trả|NaN|Infinity/)
})
test('allocation respects selected period, mode and month',()=>{
  const selectedMonth=demo.snapshots.at(-2).month
  const chart=Charts.monthly({...ctx(demo),allocationCount:6,selectedMonth,byValue:true})
  assert.equal(chart.match(/class="stack-column"/g).length,6)
  assert.ok(chart.includes(`data-month="${selectedMonth}" aria-pressed="true"`))
  assert.match(chart,/stack-plot currency/)
  const selected=demo.snapshots.find(snapshot=>snapshot.month===selectedMonth)
  assert.ok(chart.includes(PFM.money(Model.totals(selected).assets)))
  assert.match(chart,/35%/)
  assert.doesNotMatch(chart,/Nợ phải trả/)
})
test('every group row opens its own trend including debt, with no annual goal line',()=>{
  const overview=Views.overview(ctx(demo))
  for(const [key,value] of Object.entries(Model.group(demo.snapshots.at(-1)))){
    if(!value)continue
    assert.ok(overview.includes(`data-action="groupChart" data-key="${key}"`))
    const chart=Charts.categoryTrend(ctx(demo),key,3)
    assert.equal(chart.match(/class="hit /g).length,3)
    assert.ok(chart.includes(PFM.money(value)))
    assert.ok(chart.includes(PFM.categories[key].color))
    assert.doesNotMatch(chart,/goal-line/)
  }
})
test('group trends leave gaps and both charts honor privacy mode',()=>{
  const data={...demo,snapshots:demo.snapshots.slice(-12).filter((s,i)=>i!==8)}
  const chart=Charts.categoryTrend(ctx(data),'bank',12)
  assert.equal(chart.split('fill="url(#group-fade)"').length-1,2)
  const hidden=ctx(data,{hidden:true})
  for(const view of [Charts.monthly(hidden),Charts.categoryTrend(hidden,'bank',12)]){
    assert.match(view,/Đã ẩn số liệu/)
    assert.doesNotMatch(view,/₫|stack-column|class="hit |so với tháng/)
  }
})
