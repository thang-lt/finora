(() => {
  'use strict';

  const firstMonth = '1900-01';
  const lastMonth = '9999-12';
  const formatMonth = month => month.slice(5) + '/' + month.slice(0, 4);
  const validMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
    month >= firstMonth && month <= lastMonth;

  function newItem() {
    const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    return { id, name: '', category: 'cash', value: '' };
  }

  globalThis.openEditor = function openEditor({ data, month, onSave, onStart, focusItem }) {
    const { escape, categories, icon, money } = globalThis.PFM;
    const { previous, totals, shiftMonth } = globalThis.Model;
    const modal = document.createElement('dialog');
    modal.className = 'ed-modal';
    modal.setAttribute('aria-labelledby', 'ed-title');
    modal.lang = 'vi';
    modal.innerHTML = `
      <form class="ed-form" novalidate autocomplete="off">
        <header class="ed-header">
          <h2 id="ed-title">Cập nhật tài sản</h2>
          ${data.demo ? '<span class="ed-badge">Dữ liệu mẫu</span>' : ''}
          <button type="button" class="ed-icon ed-close" aria-label="Đóng">${icon('x')}</button>
        </header>
        <div class="ed-toolbar">
          <div class="ed-period">
            <button type="button" class="ed-icon ed-prev" aria-label="Tháng trước">${icon('chevron-left', 17)}</button>
            <label class="ed-date" title="Chọn tháng cập nhật">
              <span class="ed-month-label" aria-hidden="true"></span>
              <input type="month" class="ed-month" aria-label="Tháng cập nhật" placeholder="YYYY-MM" min="${firstMonth}" max="${lastMonth}" required>
            </label>
            <button type="button" class="ed-icon ed-next" aria-label="Tháng sau">${icon('chevron-right', 17)}</button>
          </div>
          <span class="ed-hint" aria-live="polite"></span>
        </div>
        <div class="ed-scroll">
          <div class="ed-labels" aria-hidden="true">
            <span>Tên khoản</span><span>Nhóm</span><span>Số dư (₫)</span>
          </div>
          <div class="ed-rows"></div>
          <div class="ed-actions">
            <button type="button" class="ed-add">${icon('plus', 17)} Thêm khoản</button>
            <button type="button" class="ed-undo" hidden>Hoàn tác xóa</button>
          </div>
        </div>
        <div class="ed-error" role="alert"></div>
        <div class="ed-totals">
          <div>Tổng tài sản<strong class="ed-assets"></strong></div>
          <div>Nợ phải trả<strong class="ed-debts"></strong></div>
          <div>Tài sản ròng<strong class="ed-net"></strong></div>
        </div>
        <footer class="ed-footer">
          ${data.demo && onStart ? '<button type="button" class="ed-start">Dùng dữ liệu cá nhân</button>' : ''}
          <button type="button" class="ed-button ed-cancel">Hủy</button>
          <button type="submit" class="ed-button ed-primary ed-save">${icon('check', 18)} Lưu cập nhật</button>
        </footer>
      </form>
      <dialog class="ed-confirm" aria-labelledby="ed-question">
        <h3 id="ed-question">Bỏ các thay đổi chưa lưu?</h3>
        <p>Các chỉnh sửa của tháng này sẽ bị mất.</p>
        <div class="ed-footer">
          <button type="button" class="ed-button ed-stay" autofocus>Quay lại</button>
          <button type="button" class="ed-button ed-primary ed-proceed">Bỏ thay đổi</button>
        </div>
      </dialog>`;

    const find = selector => modal.querySelector(selector);
    const rows = find('.ed-rows');
    const period = find('.ed-month');
    const confirm = find('.ed-confirm');
    const error = find('.ed-error');
    let baseline;
    const removed = [];

    function makeRow(item) {
      const row = document.createElement('div');
      row.className = item.name ? 'ed-row' : 'ed-row expanded';
      row.dataset.id = item.id;
      row.dataset.initial = item.value;
      row.innerHTML = `
        <span class="ed-read-name"></span>
        <span class="ed-read-group"></span>
        <input class="ed-name" type="text" aria-label="Tên khoản" maxlength="100" placeholder="Ví dụ: Sổ tiết kiệm">
        <label class="ed-category">
          <span class="ed-symbol" aria-hidden="true"></span>
          <select aria-label="Nhóm tài sản">
            ${Object.entries(categories).map(([key, category]) =>
              `<option value="${key}">${escape(category.label)}</option>`).join('')}
          </select>
          <span class="ed-arrow" aria-hidden="true">${icon('chevron-right', 15)}</span>
        </label>
        <input class="ed-value" type="text" inputmode="numeric" aria-label="Giá trị (đồng)" placeholder="0">
        <div class="ed-tools"><button type="button" class="ed-icon ed-modify" aria-label="Sửa tên và nhóm" title="Sửa tên và nhóm">${icon('pen', 16)}</button>
        <button type="button" class="ed-icon ed-remove" title="Xóa khoản" aria-label="Xóa khoản">${icon('trash', 17)}</button></div>`;
      row.querySelector('.ed-name').value = item.name;
      row.querySelector('select').value = item.category;
      row.querySelector('.ed-value').value = String(item.value);
      Holdings.configure(row,item.pricing,true);
      updateSymbol(row);
      refreshRow(row);
      return row;
    }
    function refreshRow(row){
      const name=row.querySelector('.ed-name').value.trim();
      const category=categories[row.querySelector('select').value];
      const expanded=row.classList.contains('expanded');
      row.querySelector('.ed-value').setAttribute('aria-label',name?'Số dư '+name:'Giá trị (đồng)');
      row.querySelector('.ed-read-name').textContent=name;
      row.querySelector('.ed-read-group').innerHTML=icon(category.icon,16)+escape(category.label);
      const edit=row.querySelector('.ed-modify');
      edit.innerHTML=icon(expanded?'check':'pen',16);
      edit.title=expanded?'Xong':'Sửa tên và nhóm';
      edit.setAttribute('aria-label',edit.title+' '+name);
      edit.setAttribute('aria-expanded',String(expanded));
    }

    function updateSymbol(row) {
      const group = categories[row.querySelector('select').value];
      const symbol = row.querySelector('.ed-symbol');
      symbol.style.color = group.color;
      symbol.innerHTML = icon(group.icon, 17);
    }

    function readRows() {
      return Array.from(rows.children, row => {
        const category = row.querySelector('.ed-category select').value;
        const total = row.querySelector('.ed-value');
        const pricing = total.readOnly ? Holdings.parseInputs(row) : null;
        const value = pricing
          ? Holdings.calculate(category, pricing.quantity, pricing.unit, pricing.unitPrice)
          : NumericInput.amount(total.value);
        return {
          id: row.dataset.id,
          name: row.querySelector('.ed-name').value.trim(),
          category, value,
          ...(pricing ? {pricing} : {})
        };
      });
    }

    function updateTotals() {
      const items = readRows();
      const { assets, debt: debts, net } = totals({ items });
      const safe = Number.isSafeInteger;
      find('.ed-assets').textContent = safe(assets) ? money(assets) : '—';
      find('.ed-debts').textContent = safe(debts) ? money(debts) : '—';
      find('.ed-net').textContent = safe(assets) && safe(debts) ? money(net) : '—';
      find('.ed-add').disabled = items.length >= 500;
      find('.ed-undo').hidden = !removed.length || items.length >= 500;
      error.textContent = '';
      return { items, assets, debts };
    }

    function loadMonth(next) {
      month = next;
      period.value = month;
      find('.ed-month-label').textContent = 'Tháng ' + formatMonth(month);
      find('.ed-prev').disabled = month === firstMonth;
      find('.ed-next').disabled = month === lastMonth;
      const source = data.snapshots.find(snapshot => snapshot.month === month) || previous(data, month);
      find('.ed-hint').textContent = source?.month === month ? 'Đang sửa số liệu đã lưu.' :
        source?.items.length ? `Đã sao chép từ tháng ${formatMonth(source.month)}.` : 'Nhập các khoản tài sản và nợ của bạn.';
      removed.length = 0;
      rows.replaceChildren(...(source?.items ?? [newItem()]).map(makeRow));
      baseline = JSON.stringify(readRows());
      updateTotals();
      find('.ed-scroll').scrollTop = 0;
    }

    function askBeforeDiscard(proceed) {
      if (JSON.stringify(readRows()) === baseline) return proceed();
      find('.ed-proceed').onclick = () => {
        confirm.close();
        proceed();
      };
      confirm.showModal();
    }

    function changeMonth(next) {
      period.value = month;
      if (!validMonth(next)) return report('Hãy chọn tháng hợp lệ, từ 01/1900 đến 12/9999.');
      if (next !== month) askBeforeDiscard(() => loadMonth(next));
    }

    function requestClose() {
      askBeforeDiscard(() => modal.close());
    }

    function report(message, field) {
      error.textContent = message;
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    }

    find('.ed-prev').onclick = () => changeMonth(shiftMonth(month, -1));
    find('.ed-next').onclick = () => changeMonth(shiftMonth(month, 1));
    if (period.showPicker && period.type === 'month') {
      find('.ed-date').classList.add('ed-custom-date');
      period.onclick = () => {
        try { period.showPicker(); }
        catch { find('.ed-date').classList.remove('ed-custom-date'); }
      };
      period.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          period.click();
        }
      };
    }
    period.onchange = () => changeMonth(period.value);
    find('.ed-cancel').onclick = find('.ed-close').onclick = requestClose;
    if (find('.ed-start')) find('.ed-start').onclick = () => askBeforeDiscard(() => {
      modal.close();
      onStart();
    });
    find('.ed-stay').onclick = () => confirm.close();
    modal.oncancel = event => {
      if (event.target === modal) {
        event.preventDefault();
        requestClose();
      }
    };
    modal.onclose = event => {
      if (event.target === modal) modal.remove();
    };
    modal.onclick = event => {
      if (event.target === modal) requestClose();
    };

    find('.ed-add').onclick = () => {
      const row = makeRow(newItem());
      rows.append(row);
      updateTotals();
      row.querySelector('.ed-name').focus();
      row.scrollIntoView({ block: 'nearest' });
    };
    rows.onclick = event => {
      const mode=event.target.closest('[data-mode]');
      if(mode){
        const row=mode.closest('.ed-row');
        Holdings.setMode(row,mode.dataset.mode==='quantity');
        updateTotals();
        Holdings.entry(row).focus();
        return;
      }
      const edit=event.target.closest('.ed-modify');
      if(edit){
        const row=edit.closest('.ed-row');
        const name=row.querySelector('.ed-name');
        if(row.classList.contains('expanded') && !name.value.trim()){
          return report('Hãy nhập tên khoản.',name);
        }
        row.classList.toggle('expanded');
        refreshRow(row);
        (row.classList.contains('expanded')?name:Holdings.entry(row,true)).focus();
        return;
      }
      const button = event.target.closest('.ed-remove');
      if (!button) return;
      const row = button.closest('.ed-row');
      removed.push({ row, index: Array.from(rows.children).indexOf(row) });
      row.remove();
      updateTotals();
    };
    find('.ed-undo').onclick = () => {
      const { row, index } = removed.pop();
      rows.insertBefore(row, rows.children[index] || null);
      updateTotals();
      row.scrollIntoView({ block: 'nearest' });
    };
    NumericInput.bind(rows);
    function updateRow({target,isComposing}) {
      if(isComposing || NumericInput.isComposing(target))return;
      target.removeAttribute('aria-invalid');
      const row=target.closest('.ed-row');
      if(target.matches('.ed-category select')){
        Holdings.configure(row);
        updateSymbol(row);
      }
      if(target.matches('.holding-price,.holding-qty,.holding-unit'))Holdings.drawTotal(row);
      if(target.matches('.ed-value'))
        target.classList.toggle('ed-changed',String(NumericInput.amount(target.value))!==row.dataset.initial);
      updateTotals();
    }
    rows.oninput = updateRow;
    rows.addEventListener('compositionend',updateRow);
    rows.onkeydown = event => {
      const input = event.target;
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || NumericInput.isComposing(input) || !input.matches('input')) return;
      event.preventDefault();
      const row = input.closest('.ed-row');
      const next = input.matches('.holding-qty') ? row.querySelector('.holding-price')
        : input.matches('.ed-name') ? Holdings.entry(row) : Holdings.entry(row.nextElementSibling,true);
      (next || find('.ed-save')).focus();
    };
    find('.ed-form').onsubmit = async event => {
      event.preventDefault();
      if (NumericInput.isComposing(document.activeElement)) return;
      if (period.value !== month) {
        changeMonth(period.value);
        return;
      }
      const { items, assets, debts } = updateTotals();
      for (const [index, item] of items.entries()) {
        const row = rows.children[index];
        if (!item.name || /[\x00-\x1f\x7f]/.test(item.name)) {
          row.classList.add('expanded');
          refreshRow(row);
          return report('Hãy nhập tên khoản hợp lệ.', row.querySelector('.ed-name'));
        }
        if (!Number.isSafeInteger(item.value)) {
          if(item.pricing)return report(...Holdings.issue(row,item.pricing));
          return report('Giá trị phải là số nguyên từ 0 đến 9.007.199.254.740.991 ₫. Nhập nợ bằng số dương.', row.querySelector('.ed-value'));
        }
      }
      if (!Number.isSafeInteger(assets) || !Number.isSafeInteger(debts)) {
        return report('Tổng tài sản hoặc nợ vượt giới hạn 9.007.199.254.740.991 ₫.');
      }
      if (data.snapshots.length >= 1200 && !data.snapshots.some(snapshot => snapshot.month === month)) {
        return report('Bạn đã đạt giới hạn lưu trữ 1.200 tháng.');
      }
      if (await onSave({ month, items })) modal.close();
      else if (!error.textContent) report('Chưa lưu được dữ liệu. Hãy kiểm tra bộ nhớ trình duyệt và thử lại.');
    };

    loadMonth(month);
    document.body.append(modal);
    modal.showModal();
    if(focusItem){
      const target=Array.from(rows.children).find(row=>row.dataset.id===focusItem);
      target?.scrollIntoView({block:'center'});
      Holdings.entry(target,true)?.focus({preventScroll:true});
    }
  };
})();
