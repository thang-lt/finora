(() => {
  'use strict';
  const {t,language} = globalThis.FinoraLocale ?? require('./locale.js')

  const firstMonth = '1900-01';
  const lastMonth = '9999-12';
  const formatMonth = month => language==='en' ? PFM.monthText(month) : month.slice(5) + '/' + month.slice(0, 4);
  const validMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
    month >= firstMonth && month <= lastMonth;

  function newItem() {
    const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    return { id, name: '', category: 'cash', value: '' };
  }

  globalThis.openEditor = function openEditor({ data, month, onSave, onStart, focusItem, draftScope, revision }) {
    const { escape, categories, icon, money } = globalThis.PFM;
    const { previous, totals, shiftMonth } = globalThis.Model;
    const modal = document.createElement('dialog');
    modal.className = 'ed-modal';
    modal.setAttribute('aria-labelledby', 'ed-title');
    modal.innerHTML = `
      <form class="ed-form" novalidate autocomplete="off">
        <header class="ed-header">
          <h2 id="ed-title">${t("Cập nhật tài sản")}</h2>
          ${data.demo ? `<span class="ed-badge">${t("Dữ liệu mẫu")}</span>` : ''}
          <button type="button" class="ed-icon ed-close" aria-label="${t("Đóng")}">${icon('x')}</button>
        </header>
        <div class="ed-toolbar">
          <div class="ed-period">
            <button type="button" class="ed-icon ed-prev" aria-label="${t("Tháng trước")}">${icon('chevron-left', 17)}</button>
            <label class="ed-date" title="${t("Chọn tháng cập nhật")}">
              <span class="ed-month-label" aria-hidden="true"></span>
              <input type="month" class="ed-month" aria-label="${t("Tháng cập nhật")}" placeholder="YYYY-MM" min="${firstMonth}" max="${lastMonth}" required>
            </label>
            <button type="button" class="ed-icon ed-next" aria-label="${t("Tháng sau")}">${icon('chevron-right', 17)}</button>
          </div>
          <span class="ed-hint" aria-live="polite"></span>
          <button type="button" class="link ed-empty" hidden>${language==='en'?'Start with an empty list':'Nhập danh sách mới'}</button>
          <button type="button" class="ed-review" hidden></button>
        </div>
        <div class="ed-scroll">
          <div class="ed-labels" aria-hidden="true">
            <span>${t("Tên khoản")}</span><span>${t("Nhóm")}</span><span>${t("Số dư (₫)")}</span>
          </div>
          <div class="ed-rows"></div>
          <div class="ed-actions">
            <button type="button" class="ed-add">${t("{0} Thêm khoản", icon('plus', 17))}</button>
            <button type="button" class="ed-undo" hidden>${t("Hoàn tác xóa")}</button>
          </div>
        </div>
        <div class="ed-error" role="alert"></div>
        <div class="ed-totals">
          <div>${t("Tổng tài sản")}<strong class="ed-assets"></strong><small class="ed-assets-change"></small></div>
          <div>${t("Nợ phải trả")}<strong class="ed-debts"></strong><small class="ed-debts-change"></small></div>
          <div>${t("Tài sản ròng")}<strong class="ed-net"></strong><small class="ed-net-change"></small></div>
        </div>
        <footer class="ed-footer">
          <span class="ed-draft-status" role="status"></span>
          ${data.demo && onStart ? `<button type="button" class="ed-start">${t("Thoát chế độ mẫu")}</button>` : ''}
          <button type="button" class="ed-button ed-cancel">${t("Hủy")}</button>
          <button type="submit" class="ed-button ed-primary ed-save">${t("{0} Lưu cập nhật", icon('check', 18))}</button>
        </footer>
      </form>
      <dialog class="ed-confirm" aria-labelledby="ed-question">
        <h3 id="ed-question">${t("Bỏ các thay đổi chưa lưu?")}</h3>
        <p>${t("Các chỉnh sửa của tháng này sẽ bị mất.")}</p>
        <div class="ed-footer">
          <button type="button" class="ed-button ed-stay" autofocus>${t("Quay lại")}</button>
          <button type="button" class="ed-button ed-keep">${t("Giữ nháp")}</button>
          <button type="button" class="ed-button ed-primary ed-proceed">${t("Bỏ thay đổi")}</button>
        </div>
      </dialog>
      <dialog class="ed-confirm ed-draft" aria-labelledby="ed-draft-title">
        <h3 id="ed-draft-title"></h3>
        <p></p>
        <div class="ed-footer">
          <button type="button" class="ed-button ed-exit">${t("Đóng")}</button>
          <button type="button" class="ed-button ed-discard">${t("Xóa nháp")}</button>
          <button type="button" class="ed-button ed-primary ed-resume" autofocus>${t("Tiếp tục nhập")}</button>
        </div>
      </dialog>`;

    const find = selector => modal.querySelector(selector);
    const rows = find('.ed-rows');
    const period = find('.ed-month');
    const confirm = find('.ed-confirm');
    const error = find('.ed-error');
    const prompt = find('.ed-draft');
    const status = find('.ed-draft-status');
    const review = find('.ed-review');
    const draftStore = draftScope && LocalPFM.drafts(draftScope);
    const form = find('.ed-form');
    let pendingDraft = Promise.resolve();
    let baseline, prior, balances, source, draftKey, lastDraft, draftSaved;
    const removed = [];

    function makeRow(item) {
      const row = document.createElement('div');
      row.className = item.name ? 'ed-row' : 'ed-row expanded';
      row.dataset.id = item.id;
      row.dataset.initial = item.value;
      row.innerHTML = `
        <span class="ed-read-name"></span>
        <span class="ed-read-group"></span>
        <input class="ed-name" type="text" aria-label="${t("Tên khoản")}" maxlength="100" placeholder="${language==='en'?'Name, e.g. Cash on hand':'Tên khoản, ví dụ Tiền trong ví'}">
        <label class="ed-category">
          <span class="ed-symbol" aria-hidden="true"></span>
          <select aria-label="${t("Nhóm tài sản")}">
            ${Object.entries(categories).map(([key, category]) =>
              `<option value="${key}">${escape(category.label)}</option>`).join('')}
          </select>
          <span class="ed-arrow" aria-hidden="true">${icon('chevron-right', 15)}</span>
        </label>
        <input class="ed-value" type="text" inputmode="numeric" aria-label="${t("Giá trị (đồng)")}" placeholder="${language==='en'?'Amount (VND)':'Số dư (₫)'}">
        <div class="ed-tools"><button type="button" class="ed-icon ed-modify" aria-label="${t("Sửa tên và nhóm")}" title="${t("Sửa tên và nhóm")}">${icon('pen', 16)}</button>
        <button type="button" class="ed-icon ed-remove" title="${t("Xóa khoản")}" aria-label="${t("Xóa khoản")}">${icon('trash', 17)}</button></div>
        <div class="ed-comparison"></div>`;
      row.querySelector('.ed-name').value = item.name;
      row.querySelector('select').value = item.category;
      row.querySelector('.ed-value').value = NumericInput.display(item.value);
      Holdings.configure(row,item.pricing,true);
      updateSymbol(row);
      refreshRow(row);
      return row;
    }
    function refreshRow(row){
      const name=row.querySelector('.ed-name').value.trim();
      const category=categories[row.querySelector('select').value];
      const expanded=row.classList.contains('expanded');
      row.querySelector('.ed-value').setAttribute('aria-label',name?(t("Số dư")+" ")+name:t("Giá trị (đồng)"));
      row.querySelector('.ed-read-name').textContent=name;
      row.querySelector('.ed-read-group').innerHTML=icon(category.icon,16)+escape(category.label);
      const edit=row.querySelector('.ed-modify');
      edit.innerHTML=icon(expanded?'check':'pen',16);
      edit.title=expanded?'Xong':t("Sửa tên và nhóm");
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

    // Persist unfinished text separately from the validated, synchronized profile.
    function capture() {
      return Array.from(rows.children, row => {
        const value = selector => row.querySelector(selector).value;
        const entry = {id:row.dataset.id, name:value('.ed-name'), category:value('select'), value:value('.ed-value')};
        if (row.querySelector('.ed-value').readOnly) {
          entry.pricing = {quantity:value('.holding-qty'), unitPrice:value('.holding-price'),
            unit:row.querySelector('.holding-unit')?.value || 'share'};
        }
        return entry;
      });
    }

    function writeDraft(clear=false) {
      draftSaved = false;
      if (!draftKey) return pendingDraft;
      const entries = clear ? null : capture();
      const raw = clear || JSON.stringify(entries) === baseline ? null : JSON.stringify({source,revision,entries});
      // Serialize saves and removals: a late encryption must never resurrect
      // a discarded draft or overwrite a newer edit.
      pendingDraft = pendingDraft.then(() => persistDraft(draftKey, raw));
      return pendingDraft;
    }

    async function persistDraft(name, raw) {
      draftSaved = false;
      try {
        const next = raw === null ? null : await draftStore.encode(name, raw);
        if (draftStore.getItem(name) !== lastDraft) {
          status.textContent = t("Nháp đã đổi ở tab khác.");
          return;
        }
        if (next === null) {
          if (lastDraft !== null) draftStore.removeItem(name);
          lastDraft = null;
          status.textContent = '';
          return;
        }
        draftStore.setItem(name,next);
        lastDraft = next;
        draftSaved = true;
        status.textContent = (FinoraLocale.language==='en'?'Draft in this tab until reload':'Nháp trong tab đến khi tải lại');
      } catch {
        status.textContent = t("Không lưu được nháp. Hãy lưu cập nhật.");
      }
    }

    async function offerDraft() {
      draftSaved = false;
      status.textContent = '';
      draftKey = draftStore ? `${draftStore.prefix}${data.demo?'demo':'personal'}:${month}` : null;
      if (!draftKey) return;
      try {
        lastDraft = draftStore.getItem(draftKey);
      } catch {
        draftKey = null;
        status.textContent = t("Không đọc được nháp trên máy.");
        return;
      }
      if (lastDraft === null) return;
      let restored;
      try {
        form.inert = true;
        const draft = JSON.parse(await draftStore.decode(draftKey, lastDraft));
        // Sync may change the profile revision without changing the month we edited.
        if (JSON.stringify(draft.source) === JSON.stringify(source) && Array.isArray(draft.entries) &&
            draft.entries.length <= 500) {
          const ids = new Set();
          restored = draft.entries.map(item => {
            if (!Object.hasOwn(categories,item.category) || typeof item.name !== 'string' ||
                typeof item.id !== 'string' || ids.has(item.id)) throw new Error();
            ids.add(item.id);
            return makeRow(item);
          });
        }
      } catch { /* Invalid drafts cannot be applied. */ }
      finally { form.inert = false; }
      if (!modal.open || !modal.isConnected) return;
      find('#ed-draft-title').textContent = (t("Bản nháp tháng")+" ") + formatMonth(month);
      prompt.querySelector('p').textContent = restored
        ? (FinoraLocale.language==='en'?'Draft in memory only.':'Nháp tạm thời trong tab này.')
        : t("Số liệu gốc đã thay đổi hoặc bản nháp bị lỗi. Đóng để giữ nháp, hoặc xóa nháp để mở số liệu hiện tại.");
      find('.ed-exit').onclick = () => { prompt.close(); modal.close(); };
      find('.ed-resume').disabled = !restored;
      find('.ed-resume').onclick = () => {
        rows.replaceChildren(...restored);
        updateTotals();
        prompt.close();
      };
      find('.ed-discard').onclick = async () => {
        await writeDraft(true);
        prompt.close();
      };
      prompt.oncancel = () => modal.close();
      prompt.showModal();
    }

    function changeLabel(value, before) {
      if (!Number.isSafeInteger(value) || !Number.isSafeInteger(value-before)) return '—';
      return value === before ? t("Không đổi") : (value > before ? '+' : '') + money(value-before);
    }

    function updateTotals(persist=true) {
      const items = readRows();
      const { assets, debt: debts, net } = totals({ items });
      const safe = Number.isSafeInteger;
      find('.ed-assets').textContent = safe(assets) ? money(assets) : '—';
      find('.ed-debts').textContent = safe(debts) ? money(debts) : '—';
      find('.ed-net').textContent = safe(assets) && safe(debts) ? money(net) : '—';
      const old = totals(prior);
      for (const [key,value,before] of [['assets',assets,old.assets],['debts',debts,old.debt],['net',net,old.net]]) {
        const label = find('.ed-'+key+'-change');
        label.textContent = prior ? changeLabel(value,before) : '';
        label.title = prior ? formatMonth(prior.month)+' · '+money(before) : '';
      }
      let unusual = 0;
      items.forEach((item,index) => {
        const row = rows.children[index];
        const before = balances.get(item.id);
        const changed = safe(item.value) && item.value !== before;
        const flag = changed && before > 0 && Math.abs(item.value-before) >= before*0.5;
        if (flag) unusual++;
        row.classList.toggle('is-changed',changed);
        row.classList.toggle('is-unusual',flag);
        const note = row.querySelector('.ed-comparison');
        const label = before === undefined ? (prior ? t("Khoản mới") : '') :
          formatMonth(prior.month)+' · '+money(before)+'  →  '+changeLabel(item.value,before)+(flag?(" "+t("· Kiểm tra biến động ≥ 50%")):'');
        if (note.textContent !== label) note.textContent = label;
      });
      review.hidden = !unusual;
      review.textContent = (t("Kiểm tra")+" ")+unusual+(" "+t("khoản"));
      if (persist) writeDraft();
      find('.ed-add').disabled = items.length >= 500;
      find('.ed-undo').hidden = !removed.length || items.length >= 500;
      error.textContent = '';
      return { items, assets, debts };
    }

    function loadMonth(next) {
      month = next;
      period.value = month;
      find('.ed-month-label').textContent = language==='en' ? formatMonth(month) : 'Tháng ' + formatMonth(month);
      find('.ed-prev').disabled = month === firstMonth;
      find('.ed-next').disabled = month === lastMonth;
      prior = previous(data, month);
      balances = new Map(prior?.items.map(item=>[item.id,item.value]));
      source = data.snapshots.find(snapshot => snapshot.month === month) || prior || null;
      find('.ed-hint').textContent = source?.month === month ?
        (prior ? t("Đang sửa · So với tháng {0}", formatMonth(prior.month)) : t("Đang sửa số liệu đã lưu.")) :
        source?.items.length ? (language==='en'?
          `Using balances from ${formatMonth(source.month)}. Review them before saving this month.`:
          `Đang dùng số dư từ tháng ${formatMonth(source.month)}. Kiểm tra và sửa trước khi lưu tháng này.`) :
          (language==='en'?'Enter balances in VND. For debt, enter the amount still owed.':'Nhập số dư bằng VND. Với khoản nợ, nhập số tiền còn phải trả.');
      const startEmpty=find('.ed-empty');
      startEmpty.hidden=!(source?.items.length && source.month!==month);
      startEmpty.onclick=()=>askBeforeDiscard(()=>{
        removed.length=0;
        rows.replaceChildren(makeRow(newItem()));
        startEmpty.hidden=true;
        find('.ed-hint').textContent=language==='en'?'Enter balances for this month.':'Nhập số dư của tháng này.';
        updateTotals();
      });
      removed.length = 0;
      rows.replaceChildren(...(source?.items ?? [newItem()]).map(makeRow));
      baseline = JSON.stringify(capture());
      updateTotals(false);
      find('.ed-scroll').scrollTop = 0;
      offerDraft();
    }

    async function askBeforeDiscard(proceed) {
      if (form.inert) return;
      form.inert = true;
      await pendingDraft;
      form.inert = false;
      if (!modal.open || !modal.isConnected) return;
      if (JSON.stringify(capture()) === baseline) return proceed();
      find('.ed-keep').hidden = !draftSaved;
      confirm.querySelector('p').textContent = draftSaved
        ? (FinoraLocale.language==='en'?'Reloading or closing this tab discards the draft.':'Nháp sẽ mất khi tải lại hoặc đóng tab.')
        : t("Chưa lưu được nháp. Nếu bỏ thay đổi, các chỉnh sửa của tháng này sẽ bị mất.");
      find('.ed-keep').onclick = () => {
        confirm.close();
        proceed();
      };
      find('.ed-proceed').onclick = async () => {
        await writeDraft(true);
        confirm.close();
        proceed();
      };
      confirm.showModal();
    }

    function changeMonth(next) {
      period.value = month;
      if (!validMonth(next)) return report(t("Hãy chọn tháng hợp lệ, từ 01/1900 đến 12/9999."));
      if (next !== month) askBeforeDiscard(() => loadMonth(next));
    }

    function requestClose() {
      if (find('.ed-form').inert) return;
      askBeforeDiscard(() => modal.close());
    }

    function report(message, field) {
      error.textContent = message;
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    }

    let reviewIndex = 0;
    review.onclick = () => {
      const flagged = rows.querySelectorAll('.is-unusual');
      const row = flagged[reviewIndex++ % flagged.length];
      row.scrollIntoView({block:'center'});
      Holdings.entry(row,true).focus({preventScroll:true});
    };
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
          return report(t("Hãy nhập tên khoản."),name);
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
    NumericInput.bindMoney(rows);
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
      next?.select();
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
          return report(t("Hãy nhập tên khoản hợp lệ."), row.querySelector('.ed-name'));
        }
        if (!Number.isSafeInteger(item.value)) {
          if(item.pricing)return report(...Holdings.issue(row,item.pricing));
          return report(t("Giá trị phải là số nguyên từ 0 đến 9.007.199.254.740.991 ₫. Nhập nợ bằng số dương."), row.querySelector('.ed-value'));
        }
      }
      if (!Number.isSafeInteger(assets) || !Number.isSafeInteger(debts)) {
        return report(t("Tổng tài sản hoặc nợ vượt giới hạn 9.007.199.254.740.991 ₫."));
      }
      if (data.snapshots.length >= 1200 && !data.snapshots.some(snapshot => snapshot.month === month)) {
        return report(t("Bạn đã đạt giới hạn lưu trữ 1.200 tháng."));
      }
      form.inert = true;
      let saved;
      try {
        saved = await onSave({ month, items });
        if (saved) await writeDraft(true);
      }
      finally { form.inert = false; }
      if (saved) {
        modal.close();
      }
      else if (!error.textContent) report(t("Chưa lưu được dữ liệu. Hãy kiểm tra bộ nhớ trình duyệt và thử lại."));
    };

    document.body.append(modal);
    modal.showModal();
    loadMonth(month);
    if(focusItem && !prompt.open){
      const target=Array.from(rows.children).find(row=>row.dataset.id===focusItem);
      target?.scrollIntoView({block:'center'});
      Holdings.entry(target,true)?.focus({preventScroll:true});
    }
  };
})();
