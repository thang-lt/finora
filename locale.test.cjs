const test = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const vm = require('node:vm')

function app(language) {
  const document = {documentElement:{}, querySelector:()=>({setAttribute(){}})}
  const context = vm.createContext({
    document, URL, location:{href:'http://127.0.0.1/app'},
    localStorage:{getItem:key=>key==='finora.landing.lang'?language:null}
  })
  for (const name of ['locale','model','numeric-input','holdings','storage','shared','charts','overview','views']) {
    vm.runInContext(readFileSync(join(__dirname,name+'.js'),'utf8'),context)
  }
  return context
}

const profile = {
  version:1, demo:false, goals:{2027:3000000},
  snapshots:[{month:'2027-01',items:[{
    id:'holding', name:'Vàng tiết kiệm', category:'gold', value:1500000,
    pricing:{quantity:'1.5',unit:'chi',unitPrice:1000000}
  }]}]
}

test('English preference changes UI, numbers and dates without changing item names', () => {
  const {document,PFM,Views,NumericInput,FinoraLocale} = app('en')
  const markup = Views.assets({data:profile,month:'2027-01',snapshot:profile.snapshots[0]})
  assert.equal(document.documentElement.lang,'en')
  assert.equal(document.title,'Finora · Personal finance')
  assert.equal(PFM.monthText('2027-01'),'Jan 2027')
  assert.equal(NumericInput.quantity('1,000'),'1000')
  assert.match(markup,/Vàng tiết kiệm/)
  assert.match(markup,/1,500,000 ₫/)
  assert.equal(FinoraLocale.historyLabel('Trước khi xóa tháng 2027-01'),'Before deleting month 2027-01')
})

test('switching UI language preserves JSON and CSV backup formats', () => {
  const vi = app('vi').StoragePFM
  const en = app('en').StoragePFM
  const csv = vi.toCSV(profile)
  const json = vi.toJSON(profile)
  assert.equal(en.toCSV(profile),csv)
  assert.equal(en.toJSON(profile),json)
  assert.equal(en.toJSON(en.fromCSV(csv)),json)
})
