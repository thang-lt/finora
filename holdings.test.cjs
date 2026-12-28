'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {calculate} = require('./holdings.js');
require('./storage.js');
const {validate, toJSON, fromJSON, toCSV, fromCSV} = StoragePFM;

function fixture() {
  return {version:1, demo:false, goals:{2026:2000000000}, snapshots:[
    {month:'2026-11',items:[{id:'old',name:'Gold total only',category:'gold',value:30000000}]},
    {month:'2026-12',items:[
      {id:'stock',name:'FPT',category:'stock',value:8400000,pricing:{quantity:'100',unit:'share',unitPrice:84000}},
      {id:'gold',name:'Gold fractional',category:'gold',value:18900000,pricing:{quantity:'1.5',unit:'chi',unitPrice:12600000}}
    ]}
  ]};
}

test('quantity valuation uses exact decimal arithmetic and rounds once to VND',()=>{
  assert.equal(calculate('stock','5000','share',84000),420000000);
  assert.equal(calculate('gold','1.5','chi',12600000),18900000);
  assert.equal(calculate('gold','0.000001','gram',500000),1);
  assert.equal(calculate('gold','0.000001','gram',499999),0);
  assert.equal(calculate('gold','1.000001','luong',1000000),1000001);
  assert.equal(calculate('stock','0','share',84000),0);
  assert.equal(calculate('stock','1','share',Number.MAX_SAFE_INTEGER),Number.MAX_SAFE_INTEGER);
});

test('valuation rejects fractional shares, mismatched units and unsafe balances',()=>{
  for(const args of [
    ['stock','1.5','share',100], ['stock','1','chi',100],
    ['gold','1','share',100], ['gold','0.0000001','chi',100],
    ['cash','1','chi',100], ['gold','-1','chi',100],
    ['gold','1','chi',-100], ['gold','1','chi',1.5],
    ['stock','2','share',Number.MAX_SAFE_INTEGER]
  ]) assert.ok(Number.isNaN(calculate(...args)),JSON.stringify(args));
});

test('JSON and CSV roundtrips preserve mixed legacy totals and quantity details',()=>{
  const data=fixture();
  assert.deepEqual(fromJSON(toJSON(data)),data);
  const csv=toCSV(data);
  assert.match(csv,/Finora v2/);
  assert.deepEqual(fromCSV(csv),data);
  assert.deepEqual(fromCSV(csv.replaceAll('\",\"','\";\"')),data);
  const old={...data,snapshots:[data.snapshots[0]]};
  assert.match(toCSV(old),/Finora v1/);
  assert.deepEqual(fromCSV(toCSV(old)),old);
  assert.deepEqual(fromJSON(toJSON(old)),old);
});

test('imports reject stale total values that disagree with quantity and price',()=>{
  const data=fixture();
  data.snapshots[1].items[1].value++;
  assert.throws(()=>validate(data));
  assert.throws(()=>fromJSON(JSON.stringify(data)));
  const csv=toCSV(fixture()).replace('18900000','18900001');
  assert.throws(()=>fromCSV(csv));
});
