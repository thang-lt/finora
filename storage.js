// Persistence boundary. All file imports are parsed in memory before a caller can commit them.
(() => {
  'use strict';
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')
  const key = 'pfm.data.v1';
  const jsonLimit = 5 * 1024 * 1024;
  const pricing = globalThis.Holdings ?? require('./holdings.js');
  const categories = {
    cash: 'Tiền mặt', bank: 'Ngân hàng', gold: 'Vàng', stock: 'Cổ phiếu',
    fund: 'Chứng chỉ quỹ', loan: 'Cho vay', property: 'Bất động sản',
    other: 'Khác', debt: 'Nợ phải trả'
  };
  const yearPattern = /^(?:19\d{2}|[2-9]\d{3})$/;
  const monthPattern = /^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/;

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function record(value, keys) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      && (!keys || (Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k))));
  }

  const invalidText = /[\x00-\x1f\x7f\uD800-\uDFFF\uFFFD]/u;

  function validate(data) {
    check(record(data, ['version', 'demo', 'goals', 'snapshots']) && data.version === 1 &&
      typeof data.demo === 'boolean' && record(data.goals) && Array.isArray(data.snapshots),
      t("Dữ liệu không đúng định dạng Finora phiên bản 1."));
    const goals = {};
    for (const [year, amount] of Object.entries(data.goals)) {
      check(yearPattern.test(year) && Number.isSafeInteger(amount) && amount > 0,
        t("Mục tiêu phải có năm hợp lệ và số tiền nguyên dương trong giới hạn cho phép."));
      goals[year] = amount;
    }
    check(data.snapshots.length <= 1200, t("Chỉ hỗ trợ tối đa 1.200 tháng."));
    const months = new Set();
    const snapshots = Array.from(data.snapshots, snapshot => {
      check(record(snapshot, ['month', 'items']) && typeof snapshot.month === 'string' &&
        monthPattern.test(snapshot.month) && Array.isArray(snapshot.items), t("Bản ghi tháng không hợp lệ."));
      const { month } = snapshot;
      check(!months.has(month), (t("Trùng dữ liệu tháng")+" ") + month + '.');
      months.add(month);
      check(snapshot.items.length <= 500, t("Mỗi tháng chỉ hỗ trợ tối đa 500 khoản."));
      const ids = new Set();
      const sums = { assets: 0, debts: 0 };
      const items = Array.from(snapshot.items, (item, index) => {
        const label = (t("Khoản thứ")+" ") + (index + 1) + (" "+t("của tháng")+" ") + month;
        const fields = ['id', 'name', 'category', 'value'];
        check(record(item), label + (" "+t("sai cấu trúc.")));
        const priced = Object.hasOwn(item, 'pricing');
        const hasVariant = Object.hasOwn(item, 'variant');
        if (priced) fields.push('pricing');
        if (hasVariant) fields.push('variant');
        check(record(item, fields), label + (" "+t("sai cấu trúc.")));
        const { id, name, category, value } = item;
        check(typeof id === 'string' && /^[\w.:-]{1,100}$/.test(id) && !ids.has(id),
          label + (" "+t("bị trùng mã hoặc sai mã.")));
        ids.add(id);
        check(typeof name === 'string' && name.trim() && name.length <= 100 && !invalidText.test(name),
          label + (" "+t("cần tên hợp lệ, tối đa 100 ký tự.")));
        check(typeof category === 'string' && Object.hasOwn(categories, category), label + (" "+t("sai nhóm.")));
        check(Number.isSafeInteger(value) && value >= 0, label + (" "+t("cần số tiền nguyên không âm trong giới hạn cho phép.")));
        const group = category === 'debt' ? 'debts' : 'assets';
        sums[group] += value;
        check(Number.isSafeInteger(sums[group]), (t("Tổng tài sản hoặc nợ tháng")+" ") + month + (" "+t("quá lớn.")));
        const clean = { id, name, category, value };
        // Accept the retired field in old backups, but never retain it.
        if (!priced) return clean;
        check(record(item.pricing,['quantity','unit','unitPrice']), label + (" "+t("sai thông tin định giá.")));
        const {quantity, unit, unitPrice} = item.pricing;
        check(pricing.calculate(category, quantity, unit, unitPrice) === value,
          label + (" "+t("có số lượng, đơn vị hoặc đơn giá không khớp với giá trị.")));
        clean.pricing = { quantity, unit, unitPrice };
        return clean;
      });
      return { month, items };
    });
    snapshots.sort((a, b) => a.month.localeCompare(b.month));
    const clean = { version: 1, demo: data.demo, goals, snapshots };
    check(JSON.stringify(clean).length <= jsonLimit, t("Dữ liệu vượt giới hạn 5 triệu ký tự."));
    return clean;
  }

  function fromJSON(text) {
    check(typeof text === 'string' && text.length <= jsonLimit + 1, t("Tệp JSON quá lớn hoặc không hợp lệ."));
    let data;
    try {
      // Check the original numeric token when available, before fractional VND can round to an integer.
      data = JSON.parse(text.replace(/^\uFEFF/, ''), (_, value, context) => {
        if (typeof value === 'number' && context?.source && !/^\d+$/.test(context.source)) return null;
        return value;
      });
    } catch {
      throw new Error(t("Không đọc được JSON. Hãy kiểm tra tệp đã chọn."));
    }
    return validate(data);
  }

  const toJSON = data => JSON.stringify(validate(data));

  function load() {
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch {
      throw new Error(t("Trình duyệt đang chặn quyền đọc dữ liệu cục bộ."));
    }
    if (raw === null) return null;
    const data = fromJSON(raw);
    const original = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (original.snapshots.some(snapshot => snapshot.items.some(item => Object.hasOwn(item, 'variant')))) {
      save(data);
    }
    return data;
  }

  function save(data) {
    const raw = toJSON(data);
    try {
      localStorage.setItem(key, raw);
    } catch {
      throw new Error(t("Chưa lưu được dữ liệu. Kiểm tra dung lượng và quyền lưu trữ của trình duyệt."));
    }
  }

  // The metadata row preserves demo mode even for an empty backup. Guard spreadsheet
  // formulas and long numeric strings, including a literal leading apostrophe.
  const header = ['Bản ghi', 'Kỳ', 'Mã', 'Nhóm', 'Tên', 'Giá trị (VND)'];
  const extended = [...header, 'Số lượng', 'Đơn vị', 'Đơn giá (VND)'];
  const withVariants = [...extended, 'Mã cổ phiếu / Loại vàng'];
  const schemas = new Map([
    [header.length, { columns: header, version: 'Finora v1' }],
    [extended.length, { columns: extended, version: 'Finora v2' }],
    [withVariants.length, { columns: withVariants, version: 'Finora v3' }]
  ]);
  const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
  const protect = value => /^\s*['=+@\-＝＋＠－]/u.test(value) || /^\d{16,}$/.test(value) ? "'" + value : value;
  const restore = value => value.startsWith("'") ? value.slice(1) : value;

  function toCSV(data) {
    const { goals, snapshots, demo } = validate(data);
    const lines = [];
    const hasPrices = snapshots.some(s => s.items.some(item => item.pricing));
    const {columns, version} = schemas.get(hasPrices ? extended.length : header.length);
    const row = (...fields) => lines.push(columns.map((_,i)=>quote(fields[i]??'')).join(','));
    row(...columns);
    row(version, '', '', '', demo ? 'Mẫu' : 'Cá nhân', '');
    for (const [year, amount] of Object.entries(goals)) {
      row('Mục tiêu', year, '', '', '', protect(String(amount)));
    }
    for (const { month, items } of snapshots) {
      if (!items.length) row('Tháng trống', month, '', '', '', '');
      for (const { id, category, name, value, pricing:p } of items) {
        row('Khoản', month, "'" + id, categories[category], protect(name), protect(String(value)),
          p?protect(p.quantity):'', p?pricing.units[p.unit]:'', p?protect(String(p.unitPrice)):'');
      }
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  // No field in the schema can contain a newline. Accept comma and semicolon locales.
  function parseLine(line, separator, error, width) {
    const fields = [];
    let pos = 0;
    while (pos <= line.length) {
      check(fields.length < withVariants.length, error);
      let field = '';
      if (line[pos] === '"') {
        pos++;
        while (true) {
          const end = line.indexOf('"', pos);
          check(end !== -1, error);
          field += line.slice(pos, end);
          pos = end + 1;
          if (line[pos] !== '"') break;
          field += '"';
          pos++;
        }
      } else {
        const start = pos;
        while (pos < line.length && line[pos] !== separator) pos++;
        field = line.slice(start, pos);
        check(!field.includes('"'), error);
      }
      check(pos === line.length || line[pos] === separator, error);
      fields.push(field);
      pos++;
    }
    check(!width || fields.length === width, error);
    return fields;
  }

  function fromCSV(text) {
    check(typeof text === 'string' && text.length <= jsonLimit * 2, t("Tệp CSV quá lớn hoặc không hợp lệ."));
    const lines = text.replace(/^\uFEFF/, '').trimEnd().split(/\r\n?|\n/, 150001);
    check(lines.length <= 150000, t("Tệp CSV có quá nhiều dòng."));
    const separator = lines[0].includes(';') ? ';' : ',';
    const invalid = t("Cần tệp CSV xuất từ Finora, có tiêu đề và dòng thông tin dữ liệu.");
    const columns = parseLine(lines[0],separator,invalid);
    const width = columns.length;
    const schema = schemas.get(width);
    check(lines.length >= 2 && schema && columns.every((v,i)=>v===schema.columns[i]),invalid);
    const meta = parseLine(lines[1], separator, invalid,width);
    check(meta[0] === schema.version && !meta[1] && !meta[2] && !meta[3] &&
      ['Mẫu', 'Cá nhân'].includes(meta[4]) && !meta.slice(5).some(Boolean), invalid);
    const goals = {};
    const months = new Map();
    const categoryByName = new Map(Object.entries(categories).map(([k, v]) => [v, k]));
    for (let i = 2; i < lines.length; i++) {
      const error = (t("Dòng CSV thứ")+" ") + (i + 1) + (" "+t("không hợp lệ hoặc bị trùng."));
      const [type, period, id, group, name, raw, qty, label, price, variant] = parseLine(lines[i], separator, error,width);
      const priced = !!(qty || label || price);
      check(!(priced || variant) || type==='Khoản', error);
      const amount = restore(raw);
      if (type === 'Mục tiêu') {
        check(yearPattern.test(period) && !Object.hasOwn(goals, period) && !id && !group && !name && /^\d+$/.test(amount), error);
        goals[period] = Number(amount);
      } else if (type === 'Tháng trống') {
        check(monthPattern.test(period) && !months.has(period) && !id && !group && !name && !raw, error);
        months.set(period, []);
      } else {
        check(type === 'Khoản' && monthPattern.test(period) && categoryByName.has(group) && /^\d+$/.test(amount), error);
        const items = months.get(period);
        check(!items || items.length > 0, error);
        const item = { id: restore(id), category: categoryByName.get(group), name: restore(name), value: Number(amount) };
        if(priced){
          const unit=Object.keys(pricing.units).find(key=>pricing.units[key]===label);
          check(unit && /^\d+$/.test(restore(price)),error);
          item.pricing={quantity:restore(qty).replace(',','.'),unit,unitPrice:Number(restore(price))};
        }
        if (items) items.push(item);
        else months.set(period, [item]);
      }
    }
    const snapshots = Array.from(months, ([month, items]) => ({ month, items }));
    return validate({ version: 1, demo: meta[4] === 'Mẫu', goals, snapshots });
  }

  // Persistence partitions only. Backups and the UI keep the v1 profile.
  function splitYears(data) {
    const years = {};
    for (const [year, goal] of Object.entries(data.goals)) years[year] = {goal, snapshots:[]};
    for (const snapshot of data.snapshots) {
      const year = snapshot.month.slice(0, 4);
      (years[year] ??= {snapshots:[]}).snapshots.push(snapshot);
    }
    return years;
  }

  function joinYears(years) {
    const goals = {}, snapshots = [];
    for (const [year, part] of Object.entries(years)) {
      check(yearPattern.test(year) && record(part) && Array.isArray(part.snapshots) &&
        part.snapshots.every(item => item.month.slice(0, 4) === year) &&
        (Object.hasOwn(part, 'goal') || part.snapshots.length), 'Invalid year');
      if (Object.hasOwn(part, 'goal')) goals[year] = part.goal;
      snapshots.push(...part.snapshots);
    }
    return validate({version:1, demo:false, goals, snapshots});
  }

  globalThis.StoragePFM = Object.freeze({ splitYears, joinYears, key, ...(typeof document === "undefined" ? {load,save} : {}), fromJSON, toJSON, fromCSV, toCSV, validate });
})();
