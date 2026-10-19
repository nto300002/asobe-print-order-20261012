export const MAX_ACTIVE_SESSIONS = 3;
export const OVERFLOW_MESSAGE = '総枚数を超えています、修正しますか？';

export function totalQuantity(items) {
  return items.reduce((sum, item) => sum + nonnegativeInteger(item.quantity), 0);
}

export function isPlateOnly(order) {
  return (order?.orderInput || order)?.kind === 'plate-only';
}

export function orderTargetQuantity(order) {
  return isPlateOnly(order) ? nonnegativeInteger(order.orderInput.plates) : totalQuantity(order.items);
}

export function orderUnit(order) {
  return isPlateOnly(order) ? '版' : '枚';
}

export function progress(total, completed, unit = '枚') {
  total = nonnegativeInteger(total);
  completed = nonnegativeInteger(completed);
  if (completed > total) throw new RangeError(OVERFLOW_MESSAGE);
  return {
    text: `${completed}/${total}${unit}済`,
    state: completed === 0 ? '未着手' : completed === total ? '完了' : '制作中',
  };
}

export function proposedProgress(total, completed, additional) {
  const proposed = nonnegativeInteger(completed) + nonnegativeInteger(additional);
  return proposed > nonnegativeInteger(total)
    ? { ok: false, code: 'PROGRESS_OVERFLOW' }
    : { ok: true, completed: proposed };
}

export function manualAdjustment(desiredCompleted, workCompleted) {
  return nonnegativeInteger(desiredCompleted) - nonnegativeInteger(workCompleted);
}

export function canStartSession(sessions) {
  return sessions.filter(({ status }) => status === 'running' || status === 'paused').length < MAX_ACTIVE_SESSIONS;
}

export function activeMilliseconds(segments, now = Date.now()) {
  return segments.reduce((sum, segment) => {
    const start = Number(segment.startedAt);
    const end = segment.endedAt == null ? now : Number(segment.endedAt);
    return sum + Math.max(0, end - start);
  }, 0);
}

export function truncateYen(value) {
  if (!Number.isFinite(Number(value))) throw new RangeError('金額が正しくありません');
  return Math.trunc(Number(value));
}

export function requiredUnitPriceYen(value) {
  if (value == null || String(value).trim() === '') throw new Error('単価を入力してください');
  const amount = Number(value);
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) throw new Error('単価は整数の数値で入力してください');
  if (amount < 0) throw new Error('単価は0円以上で入力してください');
  return amount;
}

export function profitYen(saleYen, costYen) {
  return truncateYen(Number(saleYen) - Number(costYen));
}

export function perSheetCostYen(totalCostYen, quantity) {
  const count = nonnegativeInteger(quantity);
  return count === 0 ? null : truncateYen(Number(totalCostYen) / count);
}

export function sheetsPerHour(sheets, milliseconds) {
  if (milliseconds <= 0) return null;
  return Math.trunc((nonnegativeInteger(sheets) * 3_600_000 / milliseconds) * 10) / 10;
}

export function applyCostSet(_currentLines, setLines) {
  return setLines.map(({ name, amount, ...rest }) => ({ name, amount: truncateYen(amount), ...rest }));
}

export function itemSaleUnitYen(item) {
  if (item.saleUnitYen != null && item.saleUnitYen !== '') return truncateYen(item.saleUnitYen);
  const count = nonnegativeInteger(item.quantity || 0);
  return count === 0 ? 0 : truncateYen(item.saleYen || 0) / count;
}

export function financialRows(items, costLines) {
  const itemRows = items.map((item) => {
    const quantity = nonnegativeInteger(item.quantity || 0);
    const saleUnitYen = itemSaleUnitYen(item);
    const costUnitYen = truncateYen(item.costUnitYen || 0);
    const saleYen = item.saleUnitYen == null || item.saleUnitYen === ''
      ? truncateYen(item.saleYen || 0)
      : truncateYen(saleUnitYen * quantity);
    const costYen = truncateYen(costUnitYen * quantity);
    return {
      id: item.id, kind: 'item', label: item.modelNumber || '品目',
      colorName: item.colorName || '', colorCode: item.colorCode || '',
      inkColor: item.inkColor || '', size: item.size || '', quantity,
      material: item.material || 'その他', saleUnitYen, costUnitYen,
      unitProfitYen: profitYen(saleUnitYen, costUnitYen), saleYen, costYen,
      profitYen: profitYen(saleYen, costYen),
    };
  });
  const extraCostRows = costLines.map((line) => {
    const costYen = truncateYen(line.amountYen || 0);
    const item = items.find((entry) => entry.id === line.itemId);
    return { id: line.id, kind: 'cost', label: line.name || '追加原価', material: line.material || item?.material || '共通',
      quantity: null, saleUnitYen: null, costUnitYen: null, unitProfitYen: null,
      saleYen: 0, costYen, profitYen: -costYen };
  });
  return [...itemRows, ...extraCostRows];
}

export function isDueSoon(dueDate, todayDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dueDate || ''))) return false;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  const today = Date.parse(`${todayDate}T00:00:00Z`);
  const days = Math.round((due - today) / 86_400_000);
  return days >= 0 && days <= 7;
}

function nonnegativeInteger(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new RangeError('0以上の整数を入力してください');
  return number;
}
