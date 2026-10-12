export const MAX_ACTIVE_SESSIONS = 3;
export const OVERFLOW_MESSAGE = '総枚数を超えています、修正しますか？';

export function totalQuantity(items) {
  return items.reduce((sum, item) => sum + nonnegativeInteger(item.quantity), 0);
}

export function progress(total, completed) {
  total = nonnegativeInteger(total);
  completed = nonnegativeInteger(completed);
  if (completed > total) throw new RangeError(OVERFLOW_MESSAGE);
  return {
    text: `${completed}/${total}枚済`,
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

export function financialRows(items, costLines) {
  const assigned = new Set();
  const itemRows = items.map((item) => {
    const linked = costLines.filter((line) => line.itemId === item.id);
    linked.forEach((line) => assigned.add(line.id));
    const saleYen = truncateYen(item.saleYen || 0);
    const costYen = linked.reduce((sum, line) => sum + truncateYen(line.amountYen || 0), 0);
    return {
      id: item.id, label: item.modelNumber || item.material || '品目',
      material: item.material || 'その他', saleYen, costYen,
      profitYen: profitYen(saleYen, costYen),
    };
  });
  const sharedRows = costLines.filter((line) => !assigned.has(line.id)).map((line) => {
    const costYen = truncateYen(line.amountYen || 0);
    return { id: line.id, label: line.name || '共通原価', material: line.material || '共通', saleYen: 0, costYen, profitYen: -costYen };
  });
  return [...itemRows, ...sharedRows];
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
