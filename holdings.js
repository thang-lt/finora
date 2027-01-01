(() => {
  'use strict';
  const {t,locale,language} = globalThis.FinoraLocale ?? require('./locale.js')
  const units = Object.freeze({share:'cổ phiếu', chi:'chỉ', luong:'lượng', gram:'gram'});
  const eligible = category => category==='stock'||category==='gold';
  const stockQty = /^\d{1,16}$/;
  const goldQty = /^\d{1,16}(?:\.\d{1,6})?$/;
  const digits = new Intl.NumberFormat(locale);
  const shownUnit = unit => unit==='share' ? t('cổ phiếu') : units[unit];
  const quantityText = quantity => language==='en' ? quantity : quantity.replace('.',',');

  // Store the decimal quantity as text. Round only once, to the nearest đồng.
  function calculate(category, quantity, unit, unitPrice) {
    if (!eligible(category) || typeof quantity!=='string' || !Number.isSafeInteger(unitPrice) || unitPrice<0) return NaN;
    if (category==='stock' ? unit!=='share'||!stockQty.test(quantity)
      : !['chi','luong','gram'].includes(unit)||!goldQty.test(quantity)) return NaN;
    const [whole, fraction='']=quantity.split('.');
    if (BigInt(whole)>BigInt(Number.MAX_SAFE_INTEGER)) return NaN;
    const scale=10n**BigInt(fraction.length);
    const total=(BigInt(whole+fraction)*BigInt(unitPrice)+scale/2n)/scale;
    return total>BigInt(Number.MAX_SAFE_INTEGER)?NaN:Number(total);
  }
  function description(p) {
    const quantity=p.unit==='share'?digits.format(Number(p.quantity)):quantityText(p.quantity);
    const unit=p.unit==='share' && language==='en' && p.quantity==='1' ? 'share' : shownUnit(p.unit);
    return quantity+' '+unit+' × '+digits.format(p.unitPrice)+' ₫';
  }
  function parseInputs(row) {
    const stock=row.querySelector('.ed-category select').value==='stock';
    const quantity=NumericInput.quantity(row.querySelector('.holding-qty').value,!stock);
    const unitPrice=NumericInput.amount(row.querySelector('.holding-price').value);
    return {quantity,unit:stock?'share':row.querySelector('.holding-unit').value,unitPrice};
  }
  function issue(row,p) {
    const stock=p.unit==='share';
    if (!(stock?stockQty:goldQty).test(p.quantity) || Number(p.quantity)>Number.MAX_SAFE_INTEGER)
      return [stock?t("Số cổ phiếu phải là số nguyên không âm."):t("Nhập số lượng vàng không âm, tối đa 6 chữ số thập phân, ví dụ 1,5."),row.querySelector('.holding-qty')];
    if (!Number.isSafeInteger(p.unitPrice))
      return [t("Nhập đơn giá bằng đồng, không âm và không có phần lẻ."),row.querySelector('.holding-price')];
    return [t("Thành tiền vượt quá giới hạn cho phép. Hãy kiểm tra số lượng và đơn giá."),row.querySelector('.holding-price')];
  }
  function drawTotal(row) {
    const input=row.querySelector('.ed-value');
    const category=row.querySelector('.ed-category select').value;
    const {quantity,unit,unitPrice}=parseInputs(row);
    row.querySelector('.holding-price-label').textContent=category==='stock'?t("Giá mỗi cổ phiếu (₫)"):t("Giá mỗi")+" "+shownUnit(unit)+' (₫)';
    const value=calculate(category,quantity,unit,unitPrice);
    input.value=Number.isNaN(value)?'':digits.format(value);
    input.classList.toggle('ed-changed',String(value)!==row.dataset.initial);
  }
  function setMode(row, byQuantity) {
    const total=row.querySelector('.ed-value');
    const block=row.querySelector('.holding');
    const fields=block.querySelector('.holding-fields');
    if(byQuantity && !total.readOnly) block.dataset.manual=total.value;
    if(!byQuantity && total.readOnly) {
      const value=NumericInput.amount(total.value);
      total.value=Number.isSafeInteger(value)?digits.format(value):block.dataset.manual||'';
    }
    fields.hidden=!byQuantity;
    total.readOnly=byQuantity;
    total.tabIndex=byQuantity?-1:0;
    total.placeholder=byQuantity?'—':'0';
    block.querySelectorAll('[data-mode]').forEach(button=>{
      button.setAttribute('aria-pressed', String((button.dataset.mode==='quantity')===byQuantity));
    });
    if(byQuantity)drawTotal(row);
  }
  function configure(row, pricing, existing=false) {
    const category=row.querySelector('.ed-category select').value;
    const previous=row.querySelector('.holding');
    if(previous?.dataset.category===category)return;
    if(previous){
      setMode(row,false);
      previous.remove();
    }
    if(!eligible(category))return;
    const stock=category==='stock';
    const block=document.createElement('div');
    block.className='holding';
    block.dataset.category=category;
    block.innerHTML=`<div class="holding-mode" role="group" aria-label="${t("Cách nhập giá trị")}">
        <button type="button" data-mode="quantity">${t("Số lượng × đơn giá")}</button>
        <button type="button" data-mode="manual">${t("Nhập tổng tiền")}</button>
      </div>
      <div class="holding-fields">
        <label>${stock?t("Số cổ phiếu"):t("Số lượng")}
          <input class="holding-qty" autocomplete="off" inputmode="${stock?'numeric':'decimal'}" maxlength="23" placeholder="${stock?'100':quantityText('1.5')}">
        </label>
        ${stock?'':`<label>${t("Đơn vị")}<select class="holding-unit"><option value="chi">${t("Chỉ")}</option><option value="luong">${t("Lượng")}</option><option value="gram">Gram</option></select></label>`}
        <span class="holding-times" aria-hidden="true">×</span>
        <label><span class="holding-price-label">${t("Đơn giá (₫)")}</span>
          <input class="holding-price" autocomplete="off" inputmode="numeric" maxlength="21" placeholder="${digits.format(stock?50000:10000000)}">
        </label>
      </div>`;
    row.append(block);
    if(pricing){
      block.querySelector('.holding-qty').value=quantityText(pricing.quantity);
      block.querySelector('.holding-price').value=NumericInput.display(pricing.unitPrice);
      if(!stock)block.querySelector('.holding-unit').value=pricing.unit;
    }
    setMode(row,!!pricing || (!existing && !row.querySelector('.ed-value').value));
  }
  function entry(row, preferPrice=false) {
    if(!row)return null;
    if(row.querySelector('.ed-value').readOnly)
      return row.querySelector(preferPrice?'.holding-price':'.holding-qty');
    return row.querySelector('.ed-value');
  }
  const api=Object.freeze({units,calculate,description,configure,drawTotal,setMode,parseInputs,issue,entry});
  globalThis.Holdings=api;
  if(typeof module!=='undefined')module.exports=api;
})();
