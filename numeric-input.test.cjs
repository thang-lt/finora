const test = require('node:test');
const assert = require('node:assert/strict');
const { amount, quantity, bind, isComposing } = require('./numeric-input.js');

test('money accepts pasted VND groups, spaces and one literal zero per key', () => {
  assert.equal(amount('1 0'), 10);
  assert.equal(amount('1.200.000 ₫'), 1200000);
  assert.equal(amount('2,500,000 VND'), 2500000);
  assert.equal(amount('2\u202F500\u00a0000'), 2500000);
  assert.equal(amount('0'), 0);
  for (const invalid of ['', ' ', '1,5', '12.3', '-1', '1e3', '9007199254740992']) {
    assert.ok(Number.isNaN(amount(invalid)), invalid);
  }
});

test('quantity keeps shares whole and accepts Vietnamese gold decimals', () => {
  assert.equal(quantity('1 000'), '1000');
  assert.equal(quantity('1.000'), '1000');
  assert.equal(quantity('1,5'), '');
  assert.equal(quantity('1,50', true), '1.5');
  assert.equal(quantity(' 0.000001 ', true), '0.000001');
  assert.equal(quantity('1,1234567', true), '');
  assert.equal(quantity('1.2.3', true), '');
});

test('Telex composition tracking never rewrites the editable field', () => {
  const listeners = new Map();
  const container = { addEventListener: (type, callback) => listeners.set(type, callback) };
  bind(container);
  assert.equal(listeners.has('input'), false);
  assert.equal(listeners.has('keydown'), false);
  assert.equal(listeners.has('paste'), false);
  assert.equal(listeners.has('focusout'), false);
  const input = { value: '12 000', matches: () => true };
  const fire = type => listeners.get(type)({ target: input });
  fire('compositionstart');
  assert.equal(isComposing(input), true);
  assert.equal(input.value, '12 000');
  fire('compositionend');
  assert.equal(isComposing(input), false);
  assert.equal(input.value, '12 000');
});
