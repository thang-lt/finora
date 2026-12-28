'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./storage.js');
const {key, load, save, validate, toJSON, fromJSON, toCSV, fromCSV} = StoragePFM;

const fixture = (...items) => ({
  version: 1, demo: false, goals: {2026: 100000000},
  snapshots: [{month: '2026-01', items: []}, {month: '2026-02', items}]
});
const stock = {id: 'stock', name: 'Chứng khoán', category: 'stock', value: 500000,
  pricing: {quantity: '20', unit: 'share', unitPrice: 25000}};
const gold = {id: 'gold', name: 'Vàng tích lũy', category: 'gold', value: 10000000};

test('retired variants are dropped from JSON without changing other holding details', () => {
  const data = fixture({...stock, variant: 'FPT'}, {...gold, variant: 'Nhẫn 9999'});
  const expected = fixture(stock, gold);
  assert.deepEqual(validate(data), expected);
  assert.deepEqual(fromJSON(JSON.stringify(data)), expected);
  assert.deepEqual(fromJSON(toJSON(data)), expected);
  assert.doesNotMatch(toJSON(data), /variant/);
  assert.equal(data.snapshots[1].items[0].variant, 'FPT');
});

test('CSV exports omit the retired column and use v1 or v2 as needed', () => {
  for (const [items, version] of [[[gold], 1], [[stock, gold], 2]]) {
    const data = fixture(...items.map(item => ({...item, variant: 'retired'})));
    const csv = toCSV(data);
    assert.match(csv, new RegExp('"Finora v' + version + '"'));
    assert.doesNotMatch(csv, /Mã cổ phiếu|Loại vàng|retired/);
    assert.deepEqual(fromCSV(csv), fixture(...items));
  }
});

function legacyCSV() {
  const variants = ["'0700", 'Nhẫn 9999'];
  return toCSV(fixture(stock, gold)).trimEnd().split('\r\n').map((line, index) => {
    if (index === 0) return line + ',"Mã cổ phiếu / Loại vàng"';
    if (index === 1) return line.replace('Finora v2', 'Finora v3') + ',""';
    return line + ',"' + (line.startsWith('"Khoản"') ? variants.shift() : '') + '"';
  }).join('\r\n') + '\r\n';
}

test('legacy CSV v3 imports retain balances and pricing but discard variants', () => {
  const csv = legacyCSV();
  for (const text of [csv, csv.replaceAll('","', '";"')]) {
    const data = fromCSV(text);
    assert.deepEqual(data, fixture(stock, gold));
    assert.doesNotMatch(toCSV(data), /0700|Nhẫn 9999|Finora v3/);
  }
  assert.throws(() => fromCSV(csv.replace('"Tháng trống","2026-01","","","","","","","",""',
    '"Tháng trống","2026-01","","","","","","","","unexpected"')));
});

test('loading existing local data removes retired fields once and preserves other values', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let raw = JSON.stringify(fixture({...stock, variant: 'FPT'}, {...gold, variant: 'SJC'}));
  let writes = 0;
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem(storageKey) { assert.equal(storageKey, key); return raw; },
    setItem(storageKey, value) { assert.equal(storageKey, key); raw = value; writes++; }
  }});
  try {
    assert.deepEqual(load(), fixture(stock, gold));
    assert.deepEqual(JSON.parse(raw), fixture(stock, gold));
    assert.equal(writes, 1);
    assert.deepEqual(load(), fixture(stock, gold));
    assert.equal(writes, 1);
    save(fixture({...gold, variant: 'SJC'}));
    assert.deepEqual(JSON.parse(raw), fixture(gold));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});

test('discarding a retired field still validates remaining data', () => {
  assert.throws(() => validate(fixture({...stock, variant: 'FPT', value: 1})));
  assert.throws(() => validate(fixture({...gold, variant: 'SJC', unused: true})));
});
