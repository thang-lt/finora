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

  const grouped = new Intl.NumberFormat(globalThis.FinoraLocale?.locale || 'vi-VN');
  function display(value) {
    const parsed = amount(String(value));
    return Number.isSafeInteger(parsed) ? grouped.format(parsed) : String(value);
  }

  // Regroup only separators from a previously valid amount. Pasted text
  // must pass the normal parser so a decimal cannot silently become an integer.
  function bindMoney(container) {
    const edits = new WeakMap();
    container.addEventListener('beforeinput', event => {
      const field = event.target;
      edits.delete(field);
      if (!field.matches(moneyFields) || field.readOnly || event.isComposing || isComposing(field)) return;
      if (field.value !== display(field.value) || !Number.isSafeInteger(amount(field.value))) return;
      if (event.inputType === 'insertText' && /^\d+$/.test(event.data)) edits.set(field, true);
      if (!['deleteContentBackward','deleteContentForward'].includes(event.inputType)) return;
      edits.set(field, true);
      const pos = field.selectionStart;
      if (pos !== field.selectionEnd) return;
      if (event.inputType === 'deleteContentBackward' && /[.,]/.test(field.value[pos-1]))
        field.setSelectionRange(pos-2,pos);
      if (event.inputType === 'deleteContentForward' && /[.,]/.test(field.value[pos]))
        field.setSelectionRange(pos,pos+2);
    });
    container.addEventListener('input', event => {
      const field = event.target;
      const regroup = edits.delete(field);
      if (!field.matches(moneyFields) || field.readOnly || event.isComposing || isComposing(field)) return;
      const raw = field.value;
      const next = display(regroup ? raw.replace(/[.,]/g,'') : raw);
      if (next === raw) return;
      const right = raw.slice(field.selectionStart).replace(/\D/g,'').length;
      let pos = next.length;
      for (let n=0; pos>0 && n<right;) if (/\d/.test(next[--pos])) n++;
      field.value = next;
      field.setSelectionRange(pos,pos);
    });
  }

  function bind(container) {
    if (bound.has(container)) return;
    bound.add(container);
    container.addEventListener('compositionstart', ({ target }) => {
      if (target.matches?.(numberFields)) composing.add(target);
    });
    container.addEventListener('compositionend', ({ target }) => composing.delete(target));

  }

  const api = Object.freeze({ amount, quantity, bind, bindMoney, display, isComposing });
  globalThis.NumericInput = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
