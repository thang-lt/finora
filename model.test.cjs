const test = require('node:test');
const assert = require('node:assert/strict');
require('./model.js');
const { totals, group, shiftMonth, previous, series, change, progress } = globalThis.Model;

const snapshot = {
  month: '2025-12',
  items: [
    { id: '1', name: 'Tài khoản', category: 'bank', value: 30 },
    { id: '2', name: 'Tiết kiệm', category: 'bank', value: 50 },
    { id: '3', name: 'Cho vay', category: 'loan', value: 20 },
    { id: '4', name: 'Vay mua nhà', category: 'debt', value: 110 },
    { id: '5', name: 'Thẻ tín dụng', category: 'debt', value: 10 },
  ],
};
const empty = { month: '2026-02', items: [] };
const data = { snapshots: [empty, { month: '2025-10', items: [] }, snapshot] };

test('groups balances and separates money lent from money owed', () => {
  assert.deepEqual(group(snapshot), {
    cash: 0, bank: 80, gold: 0, stock: 0, fund: 0, loan: 20, property: 0, other: 0, debt: 120,
  });
  assert.deepEqual(totals(snapshot), { assets: 100, debt: 120, net: -20 });
  assert.deepEqual(totals(null), { assets: 0, debt: 0, net: 0 });
  assert.deepEqual(group(), group(empty));
});

test('shifts calendar months across year boundaries in either direction', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2024-12', 14), '2026-02');
  assert.equal(shiftMonth('2026-02', -24), '2024-02');
});

test('finds the closest earlier snapshot independent of order', () => {
  assert.equal(previous(data, '2026-02'), snapshot);
  assert.equal(previous(data, '2026-03'), empty);
  assert.equal(previous(data, '2025-10'), null);
});

test('returns chronological monthly points, keeping gaps separate from zeros', () => {
  assert.deepEqual(series(data, '2026-02', 3), [
    { month: '2025-12', assets: 100, debt: 120, net: -20 },
    { month: '2026-01', assets: null, debt: null, net: null },
    { month: '2026-02', assets: 0, debt: 0, net: 0 },
  ]);
  assert.deepEqual(series(data, '2026-01', 0), []);
});

test('measures signed changes even for negative balances and undefined rates', () => {
  assert.deepEqual(change(-10, -20), { amount: 10, percent: 50 });
  assert.deepEqual(change(0, 20), { amount: -20, percent: -100 });
  assert.deepEqual(change(30, 0), { amount: 30, percent: null });
  assert.deepEqual(change(null, 10), { amount: null, percent: null });
  assert.deepEqual(change(10), { amount: null, percent: null });
});

test('returns unclamped progress only for valid balances and positive goals', () => {
  assert.equal(progress(-20, 80), -25);
  assert.equal(progress(100, 80), 125);
  assert.equal(progress(0, 80), 0);
  assert.equal(progress(null, 80), null);
  for (const goal of [null, undefined, 0, -1, Infinity]) assert.equal(progress(20, goal), null);
});
