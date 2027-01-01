(() => {
  'use strict';

  const moneyFields = '.ed-value,.holding-price,#amount';
  const numberFields = moneyFields + ',.holding-qty';
  const composing = new WeakSet();
  const bound = new WeakSet();

  function compactSpaces(text) {
    // Allow the space key and spaced groups copied from another application.
    return typeof text === 'string' ? text.trim().replace(/[\p{Zs}\t]/gu, '') : '';
  }

  function integerDigits(text, allowCommaGroups) {
    if (/^\d+$/.test(text)) return text;
    if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) return text.replaceAll('.', '');
    if (allowCommaGroups && /^\d{1,3}(?:,\d{3})+$/.test(text)) return text.replaceAll(',', '');
    return '';
  }

  function amount(text) {
    const plain = compactSpaces(text).replace(/(?:₫|đ|VND)$/iu, '');
    const digits = integerDigits(plain, true);
    const value = Number(digits);
    return digits && Number.isSafeInteger(value) ? value : NaN;
  }

  function quantity(text, decimal = false) {
    const plain = compactSpaces(text);
    const [whole, fraction] = decimal ? plain.split(/[.,]/) : [integerDigits(plain, globalThis.FinoraLocale?.language === 'en')];
    if (!/^\d+$/.test(whole) || !Number.isSafeInteger(Number(whole))) return '';
    if (decimal && !/^\d+(?:[.,]\d{1,6})?$/.test(plain)) return '';
    const normalizedWhole = String(Number(whole));
    const normalizedFraction = fraction?.replace(/0+$/, '');
    return normalizedFraction ? normalizedWhole + '.' + normalizedFraction : normalizedWhole;
  }

  function isComposing(input) {
    return composing.has(input);
  }

  function bind(container) {
    if (bound.has(container)) return;
    bound.add(container);
    container.addEventListener('compositionstart', ({ target }) => {
      if (target.matches?.(numberFields)) composing.add(target);
    });
    container.addEventListener('compositionend', ({ target }) => composing.delete(target));

  }

  const api = Object.freeze({ amount, quantity, bind, isComposing });
  globalThis.NumericInput = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
