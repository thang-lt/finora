const test = require('node:test')
const assert = require('node:assert/strict')
require('./sync.js')
require('./storage.js')
require('./shared.js')
const {planImport,combine} = require('./import-ui.js')

const month=(month,value)=>({month,items:value===null?[]:[{id:'cash',category:'cash',name:'Tiền',value}]})
const profile=(snapshots,goals)=>StoragePFM.validate({version:1,demo:false,snapshots,goals})
const current=profile([month('2025-01',10),month('2025-02',null),month('2025-03',20)],{2024:100,2025:200})
const file=profile([month('2025-02',90),month('2025-03',20),month('2025-04',null)],{2025:400,2026:500})

test('missing-only import preserves empty months, skips identical records and adds only new keys',()=>{
  const plan=planImport(current,file)
  assert.deepEqual(plan.conflicts,[{kind:'month',key:'2025-02'},{kind:'goal',key:'2025'}])
  assert.equal(plan.months,1)
  assert.equal(plan.goals,1)
  assert.deepEqual(plan.merged,profile([...current.snapshots,month('2025-04',null)],{2024:100,2025:200,2026:500}))
})

test('merging requires every decision and supports independent month and goal choices',()=>{
  const plan=planImport(current,file)
  assert.throws(()=>combine(plan,file,['file']),/chọn bản/)
  const result=combine(plan,file,['file','current'])
  assert.equal(result.snapshots[1].items[0].value,90)
  assert.equal(result.goals[2025],200)
  assert.equal(result.snapshots[0].month,'2025-01')
  const alternative=combine(plan,file,['current','file'])
  assert.deepEqual(alternative.snapshots[1].items,[])
  assert.equal(alternative.goals[2025],400)
  assert.equal(current.goals[2025],200)
  assert.deepEqual(planImport(result,file).conflicts,[{kind:'goal',key:'2025'}])
})

test('demo and recovery previews only allow confirmed personal replacement and escape untrusted text',t=>{
  const controls={}
  global.document={getElementById:id=>controls[id]}
  t.after(()=>{delete global.document})
  const next=structuredClone(file)
  next.demo=true
  next.snapshots.at(-1).items=[{...current.snapshots[0].items[0],name:'<img>'}]
  for(const loadError of [null,'error']){
    let confirm,receipt
    showImport({
      data:{...current,demo:!loadError},next,name:'<file>',loadError,
      dialog(title,body){
        assert.doesNotMatch(body,/import-merge|import-missing|<img>|<file>/)
        assert.match(body,/&lt;img&gt;/)
        assert.match(body,/&lt;file&gt;/)
        for(const [,id] of body.matchAll(/ id="([^"]+)"/g))controls[id]={}
      },
      latest:profile=>profile.snapshots.at(-1).month,
      confirmAction:(title,body,label,callback)=>{confirm=callback},
      save:(...args)=>{receipt=args}
    })
    controls['import-replace'].onclick()
    assert.equal(receipt,undefined)
    confirm()
    assert.deepEqual(receipt[0],{...next,demo:false})
    assert.equal(receipt[4],!!loadError)
    assert.equal(receipt[5],'Trước khi nhập tệp')
  }
})
