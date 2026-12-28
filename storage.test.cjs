'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./storage.js');
const { key, load, save, validate, fromJSON, fromCSV, toJSON, toCSV } = StoragePFM;

function fixture() {
  return {
    version: 1,
    demo: false,
    goals: { 2025: 1000000, 2026: Number.MAX_SAFE_INTEGER },
    snapshots: [
      { month: '2025-12', items: [] },
      { month: '2026-02', items: [
        { id: '0001', name: 'Ví "Hà Nội", tiền mặt', category: 'cash', value: 0 },
        { id: 'id-2', name: 'Ngân hàng', category: 'bank', value: Number.MAX_SAFE_INTEGER },
        { id: '-01', name: 'Nợ nhà', category: 'debt', value: 25000000 }
      ] }
    ]
  };
}

test('backups preserve Vietnamese text, empty periods, demo flag and VND precision', () => {
  for (const data of [fixture(), { version: 1, demo: true, goals: {}, snapshots: [] }]) {
    assert.deepEqual(fromJSON('\uFEFF' + toJSON(data)), data);
    const csv = toCSV(data);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.deepEqual(fromCSV(csv), data);
    assert.deepEqual(fromCSV(csv.slice(1).replaceAll('","', '";"').replaceAll('\r\n', '\n')), data);
  }
});

test('CSV neutralizes spreadsheet formulas without changing the saved data', () => {
  const data = fixture();
  for (const name of ['=1+2', ' -5', '+1', '@A1', "'abc", '＝1+2']) {
    data.snapshots[1].items[0].name = name;
    const csv = toCSV(data);
    assert.ok(csv.includes('"' + "'" + name + '"'));
    assert.deepEqual(fromCSV(csv), data);
  }
});

test('validation returns a sorted deep copy', () => {
  const data = fixture();
  data.snapshots.reverse();
  const copy = validate(data);
  assert.deepEqual(copy, fixture());
  copy.snapshots[1].items[0].name = 'changed';
  assert.equal(data.snapshots[0].items[0].name, fixture().snapshots[1].items[0].name);
});

test('reject invalid shape, dates, duplicate months, invalid goals and unsupported data', () => {
  const data = fixture();
  for (const invalid of [
    null, {}, { ...data, demo: 0 }, { ...data, version: 2 }, { ...data, unexpected: 0 },
    { ...data, goals: { 2026: 0 } }, { ...data, goals: { 2026: '123' } }, { ...data, goals: { x: 123 } },
    { ...data, snapshots: [{ month: '2026-13', items: [] }] },
    { ...data, snapshots: [...data.snapshots, data.snapshots[0]] }
  ]) assert.throws(() => fromJSON(JSON.stringify(invalid)));
  assert.throws(() => fromJSON('{"incomplete"'));
});

test('reject invalid items, duplicate IDs and unsafe totals', () => {
  for (const patch of [
    { id: '-01' }, { id: 'x\n' }, { name: '  ' }, { name: 'x\n' }, { name: 'x'.repeat(101) },
    { category: 'toString' }, { category: 'unknown' }, { value: -1 }, { value: 1.2 },
    { value: NaN }, { value: 1 }, { value: Number.MAX_SAFE_INTEGER + 1 }
  ]) {
    const data = fixture();
    Object.assign(data.snapshots[1].items[0], patch);
    assert.throws(() => validate(data));
  }
});

test('CSV rejects malformed values, conflicting rows and incomplete files', () => {
  const csv = toCSV(fixture());
  for (const invalid of [
    '', 'abc', csv.replace('Finora v1', 'Finora v2'), csv.replace('25000000', '25e6'),
    csv.replace('Ngân hàng', 'Other'), csv.replace('2025-12', '2026-02'),
    csv + csv.split('\r\n')[2], csv.slice(0, -3), csv + ',,,,'
  ]) assert.throws(() => fromCSV(invalid));
});

test('storage only commits valid data, reports unavailable storage, and leaves corrupt input untouched', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const store = new Map();
  const mock = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, raw) => store.set(k, raw)
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mock });
  assert.equal(load(), null);
  save(fixture());
  assert.deepEqual(load(), fixture());
  assert.throws(() => save({}));
  assert.equal(store.get(key), toJSON(fixture()));
  store.set(key, '');
  assert.throws(() => load());
  assert.equal(store.get(key), '');
  mock.getItem = mock.setItem = () => { throw new Error('unavailable'); };
  assert.throws(() => load(), /Trình duyệt/);
  assert.throws(() => save(fixture()), /Chưa lưu/);
});
