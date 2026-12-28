(() => {
  'use strict';

  // Storage validates the snapshot values. Debt is stored as a positive balance.
  function group(snapshot) {
    const sums = { cash: 0, bank: 0, gold: 0, stock: 0, fund: 0, loan: 0, property: 0, other: 0, debt: 0 };
    for (const item of snapshot?.items ?? []) sums[item.category] += item.value;
    return sums;
  }

  function totals(snapshot) {
    const { debt, ...balances } = group(snapshot);
    const assets = Object.values(balances).reduce((total, value) => total + value, 0);
    return { assets, debt, net: assets - debt };
  }

  // Calendar arithmetic avoids local timezone and end-of-month effects.
  function shiftMonth(month, offset) {
    const [year, number] = month.split('-').map(Number);
    const index = year * 12 + number - 1 + offset;
    return String(Math.floor(index / 12)).padStart(4, '0') + '-' + String(index % 12 + 1).padStart(2, '0');
  }

  function previous(data, month) {
    let closest = null;
    for (const snapshot of data.snapshots) {
      if (snapshot.month < month && (!closest || snapshot.month > closest.month)) closest = snapshot;
    }
    return closest;
  }

  // Keep gaps distinct from recorded months with zero balances.
  function timeline(data, month, count, project) {
    const byMonth = new Map(data.snapshots.map(snapshot => [snapshot.month, snapshot]));
    return Array.from({ length: count }, (_, i) => {
      const key = shiftMonth(month, i + 1 - count);
      const snapshot = byMonth.get(key);
      return { month: key, ...project(snapshot) };
    });
  }

  function series(data, month, count) {
    return timeline(data, month, count, s => s ? totals(s) : { assets: null, debt: null, net: null });
  }

  // A missing group in a saved snapshot has zero balance. An unsaved month has no data.
  function groupSeries(data, month, count) {
    return timeline(data, month, count, snapshot => {
      if (!snapshot) return { groups: null, assets: null };
      const groups = group(snapshot);
      const { debt, ...assets } = groups;
      return { groups, assets: Object.values(assets).reduce((sum, value) => sum + value, 0) };
    });
  }

  function change(current, prior) {
    if (!Number.isFinite(current) || !Number.isFinite(prior)) return { amount: null, percent: null };
    const amount = current - prior;
    return { amount, percent: prior === 0 ? null : amount / Math.abs(prior) * 100 };
  }

  function progress(net, goal) {
    if (!Number.isFinite(net) || !Number.isFinite(goal) || goal <= 0) return null;
    return net / goal * 100;
  }

  globalThis.Model = { totals, group, shiftMonth, previous, series, groupSeries, change, progress };
})();
