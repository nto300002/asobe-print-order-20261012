import { ActionValidationError } from './action-errors.mjs';
import {
  MAX_ACTIVE_SESSIONS,
  OVERFLOW_MESSAGE,
  manualAdjustment,
  totalQuantity,
  isPlateOnly,
  orderTargetQuantity,
  activeMilliseconds,
  truncateYen,
} from './domain.mjs';
import { calculatedBodySaleYen, calculateEstimate, defaultEstimateSettings, dtfSheetsForInput, evaluateMaterialFormula, isDtfPrintMethod } from './estimate.mjs';

export function emptyState() {
  return { orders: [], sessions: [], estimateSettings: defaultEstimateSettings() };
}

function validateOrderInput(input) {
  const positive = (key, label) => {
    if (input[key] === '' || input[key] == null || !Number.isInteger(Number(input[key])) || Number(input[key]) < 1) throw new ActionValidationError(`${label}は1以上の整数で入力してください`);
  };
  if (isPlateOnly(input)) {
    positive('plates', '版数');
    for (const key of ['quantity', 'colors', 'locations']) {
      if (input[key] != null && input[key] !== '' && Number(input[key]) !== 0) throw new ActionValidationError('製版のみでは印刷項目を0にしてください');
    }
    return;
  }
  if (isDtfPrintMethod(input)) {
    try {
      dtfSheetsForInput(input);
    } catch (error) {
      throw new ActionValidationError(error.message);
    }
  } else if (input.plates === '' || input.plates == null || !Number.isInteger(Number(input.plates)) || Number(input.plates) < 0) {
    throw new ActionValidationError('版数は0以上の整数で入力してください');
  }
  if (Array.isArray(input.bodyLines)) {
    if (!input.bodyLines.length || input.bodyLines.some((line) => !String(line.bodyId || '').trim())) throw new ActionValidationError('ボディ名を入力してください');
    for (const line of input.bodyLines) {
      if (line.quantity === '' || line.quantity == null || !Number.isInteger(Number(line.quantity)) || Number(line.quantity) < 1) throw new ActionValidationError('各ボディの枚数は1以上の整数で入力してください');
    }
    if (input.bodyLines.reduce((sum, line) => sum + Number(line.quantity), 0) !== Number(input.quantity)) throw new ActionValidationError('注文枚数と各ボディの枚数を揃えてください');
  } else if (!String(input.bodyId || '').trim()) throw new ActionValidationError('ボディ名を入力してください');
  positive('quantity', '枚数');
  positive('colors', '色数');
  positive('locations', 'プリント箇所数');
}

export function workStaffCountForOrder(order, settings) {
  return order?.orderInput?.workers ?? order?.estimate?.input?.workers ?? order?.estimate?.settings?.workers ?? settings?.workers ?? 1;
}

export function completedForOrder(state, orderId) {
  const order = state.orders.find((entry) => entry.id === orderId);
  if (!order) return 0;
  const fromWork = state.sessions
    .filter((entry) => entry.orderId === orderId && entry.status === 'completed')
    .reduce((sum, entry) => sum + entry.completedQuantity, 0);
  return fromWork + (order.progressAdjustment || 0);
}

export function workStatusForOrder(state, orderId) {
  const order = state.orders.find((entry) => entry.id === orderId);
  const sessions = state.sessions.filter((entry) => entry.orderId === orderId);
  if (sessions.some((entry) => entry.status === 'running')) return '着手中';
  if (sessions.some((entry) => entry.status === 'paused')) return '中断';
  if (order) {
    const total = orderTargetQuantity(order);
    const completed = completedForOrder(state, orderId);
    if (total > 0 && completed >= total) return '完了';
    if (sessions.some((entry) => entry.status === 'finished' || (entry.status === 'completed' && entry.segments?.length))) return '完了';
    if (completed > 0) return '着手中';
  } else if (sessions.some((entry) => entry.status === 'finished' || (entry.status === 'completed' && entry.segments?.length))) {
    return '完了';
  }
  return '未着手';
}

export function unreviewedSessions(state) {
  return state.sessions.filter((session) => session.status === 'completed' && !session.reviewedAt);
}

export function filterOrders(state, { query = '', status = 'all', sort = 'due-asc' } = {}) {
  const q = query.trim().toLocaleLowerCase();
  return state.orders
    .filter((order) => !order.deletedAt)
    .filter((order) => !q || [order.customerName, order.content, order.printMethod].some((value) => String(value || '').toLocaleLowerCase().includes(q)))
    .filter((order) => {
      if (status === 'all') return true;
      return workStatusForOrder(state, order.id) === ({ todo: '未着手', running: '着手中', paused: '中断', done: '完了' }[status] || status);
    })
    .sort((a, b) => sort === 'due-desc'
      ? String(b.dueDate || '').localeCompare(String(a.dueDate || ''))
      : sort === 'updated'
        ? Number(b.updatedAt || 0) - Number(a.updatedAt || 0)
        : String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
}

const ALLOWED_ESTIMATE_SETTING_KEYS = [
  'targetHourlyYen', 'workers', 'mistakeRate', 'basicFieldOrder', 'plateSaleYen',
  'printTiers', 'bodyCatalogVersion', 'bodies', 'materials',
  'printMinutesPerUnit', 'pressMinutesPerItem', 'adjustmentMinutes', 'adjustmentEvery',
];

function asValidationError(fn) {
  try {
    return fn();
  } catch (error) {
    if (error instanceof ActionValidationError) throw error;
    throw new ActionValidationError(error instanceof Error ? error.message : '入力内容を確認してください');
  }
}

function compactEstimateSettings(settings, result) {
  const snapshot = structuredClone(settings);
  const usedBodyIds = new Set((result?.bodyLines || []).map((line) => line.body?.id || line.bodyId).filter(Boolean));
  if (Array.isArray(snapshot.bodies) && usedBodyIds.size > 0) {
    snapshot.bodies = snapshot.bodies.filter((body) => usedBodyIds.has(body.id));
  }
  return snapshot;
}

export function applyAction(current, action, now = Date.now()) {
  const state = structuredClone(current || emptyState());
  const order = action.orderId ? state.orders.find((entry) => entry.id === action.orderId && !entry.deletedAt) : null;
  const session = action.sessionId ? state.sessions.find((entry) => entry.id === action.sessionId) : null;
  const positivePeople = (value) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 6) throw new ActionValidationError('作業人数は1〜6人で入力してください');
    return number;
  };
  const quantity = (value) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0) throw new ActionValidationError('枚数は0以上の整数で入力してください');
    return number;
  };
  const requireOrder = () => {
    if (!order) throw new ActionValidationError('オーダーが見つかりません');
    return order;
  };
  const requireSession = () => {
    if (!session) throw new ActionValidationError('作業が見つかりません');
    return session;
  };
  const ensureProgress = (target, proposed) => {
    if (proposed < 0) throw new ActionValidationError('進捗は0枚以上にしてください');
    if (proposed > orderTargetQuantity(target)) throw new ActionValidationError(isPlateOnly(target) ? '予定版数を超えています、修正しますか？' : OVERFLOW_MESSAGE);
  };
  const activeCount = () => state.sessions.filter((entry) => entry.status === 'running' || entry.status === 'paused').length;
  const phaseMilliseconds = (timer) => (timer?.elapsedMs || 0) + (timer?.startedAt == null ? 0 : Math.max(0, now - timer.startedAt));

  switch (action.type) {
    case 'estimate.settings.save': {
      if (!action.settings || typeof action.settings !== 'object' || Array.isArray(action.settings)) {
        throw new ActionValidationError('見積設定が正しくありません');
      }
      const settings = {};
      for (const key of ALLOWED_ESTIMATE_SETTING_KEYS) {
        if (key in action.settings) settings[key] = structuredClone(action.settings[key]);
      }
      if (!Array.isArray(settings.bodies) || !Array.isArray(settings.materials) || !Array.isArray(settings.printTiers)) throw new ActionValidationError('見積設定が正しくありません');
      settings.bodies = settings.bodies.map((body) => {
        if (!String(body.name || '').trim()) throw new ActionValidationError('ボディ名を入力してください');
        const fallbackSaleYen = asValidationError(() => calculatedBodySaleYen(body.costYen));
        const saleYen = body.saleYen === '' || body.saleYen == null ? fallbackSaleYen : Number(body.saleYen);
        if (!Number.isSafeInteger(saleYen) || saleYen < 0) throw new ActionValidationError('販売単価は0以上の整数で入力してください');
        return { ...body, saleYen };
      });
      for (const material of settings.materials) {
        if (!String(material.name || '').trim()) throw new ActionValidationError('材料名を入力してください');
        asValidationError(() => evaluateMaterialFormula(material.formula, { 単価: Number(material.unitYen), 枚数: 2, 刷り直し枚数: 0, 色数: 1, 箇所数: 1, 版数: 1 }));
      }
      const probeBody = settings.bodies[0] || { id: '__probe__', name: 'probe', costYen: 0, saleYen: 0 };
      asValidationError(() => calculateEstimate({ bodyId: probeBody.id, quantity: 2, colors: 1, locations: 1, plates: 1, plateMinutes: 0 }, { ...settings, bodies: [probeBody] }));
      state.estimateSettings = settings;
      break;
    }
    case 'estimate.save': {
      const target = requireOrder();
      const settings = structuredClone(state.estimateSettings || defaultEstimateSettings());
      if (!action.input || typeof action.input !== 'object' || Array.isArray(action.input)) {
        throw new ActionValidationError('見積入力が正しくありません');
      }
      const { setId, extraLines, ...input } = structuredClone(action.input);
      if (isPlateOnly(target) !== isPlateOnly(input)) throw new ActionValidationError('注文種別は編集画面で変更してください');
      if (!isPlateOnly(input)) {
        input.printMethod = input.printMethod || target.printMethod || '';
        if (isDtfPrintMethod(input)) input.plates = 0;
        else delete input.dtfSheets;
      } else {
        delete input.dtfSheets;
        delete input.printMethod;
      }
      validateOrderInput(input);
      const result = asValidationError(() => calculateEstimate(input, settings));
      if (Array.isArray(input.bodyLines) && !isPlateOnly(input)) {
        if (completedForOrder(state, target.id) > result.quantity) throw new ActionValidationError('進捗済み数量より少ない数量には変更できません');
        target.items = input.bodyLines.map((line, index) => ({
          ...target.items.find((item) => item.id === line.id), id: line.id || crypto.randomUUID(),
          quantity: Number(line.quantity), modelNumber: result.bodyLines[index].body.name,
          saleUnitYen: null, costUnitYen: 0, saleYen: 0,
        }));
      } else if (target.items.length === 1) {
        if (completedForOrder(state, target.id) > (result.kind === 'plate-only' ? result.plates : result.quantity)) throw new ActionValidationError('進捗済み数量より少ない数量には変更できません');
        target.items[0].quantity = result.quantity;
      } else if (totalQuantity(target.items) !== result.quantity) {
        throw new ActionValidationError('複数品目の合計枚数と見積枚数を揃えてください');
      }
      target.estimate = { input, settings: compactEstimateSettings(settings, result), result, updatedAt: now };
      target.orderInput = structuredClone(input);
      target.quantityChanged = null;
      target.updatedAt = now;
      break;
    }
    case 'estimate.phase.start':
    case 'estimate.phase.stop': {
      const target = requireOrder();
      if (!['adjustment', 'print', 'press'].includes(action.phase)) throw new ActionValidationError('作業工程が正しくありません');
      target.phaseTimers ||= {};
      const timer = target.phaseTimers[action.phase] || { elapsedMs: 0, startedAt: null };
      if (action.type === 'estimate.phase.start') {
        if (timer.startedAt != null) throw new ActionValidationError('この工程は計測中です');
        timer.startedAt = now;
      } else {
        if (timer.startedAt == null) throw new ActionValidationError('この工程は計測されていません');
        timer.elapsedMs += Math.max(0, now - timer.startedAt);
        timer.startedAt = null;
      }
      target.phaseTimers[action.phase] = timer;
      target.updatedAt = now;
      break;
    }
    case 'order.create': {
      const fields = [['customerName', '顧客名'], ['content', '内容'], ['dueDate', '納期'], ['handoffDate', '引き渡し日']];
      if (!isPlateOnly(action.order?.orderInput)) fields.push(['printMethod', 'プリント方法']);
      for (const [key, label] of fields) {
        if (!String(action.order?.[key] || '').trim()) throw new ActionValidationError(`${label}を入力してください`);
      }
      const next = normalizeOrder(action.order, now);
      next.deletedAt = null;
      next.createdAt = now;
      next.progressAdjustment = 0;
      next.quantityChanged = null;
      if (next.orderInput) {
        if (!isPlateOnly(next.orderInput)) {
          next.orderInput.printMethod = next.printMethod || next.orderInput.printMethod || '';
          if (isDtfPrintMethod(next.orderInput)) next.orderInput.plates = 0;
          else delete next.orderInput.dtfSheets;
        } else {
          next.printMethod = '';
          delete next.orderInput.dtfSheets;
          delete next.orderInput.printMethod;
        }
        validateOrderInput(next.orderInput);
        if (Number(next.orderInput.quantity || 0) !== totalQuantity(next.items)) throw new ActionValidationError('注文枚数と品目の枚数を揃えてください');
        asValidationError(() => calculateEstimate(next.orderInput, state.estimateSettings || defaultEstimateSettings()));
      }
      if (state.orders.some((entry) => entry.id === next.id)) throw new ActionValidationError('同じIDのオーダーがあります');
      state.orders.push(next);
      break;
    }
    case 'order.update': {
      const target = requireOrder();
      const updates = normalizeOrder({ ...target, ...action.order, id: target.id }, now);
      if (isPlateOnly(target) !== isPlateOnly(updates) && completedForOrder(state, target.id) > 0) throw new ActionValidationError('進捗がある注文の種別は変更できません');
      let invalidateEstimate = false;
      if (updates.orderInput) {
        if (!isPlateOnly(updates.orderInput)) {
          updates.orderInput.printMethod = updates.printMethod || updates.orderInput.printMethod || '';
          if (isDtfPrintMethod(updates.orderInput)) updates.orderInput.plates = 0;
          else delete updates.orderInput.dtfSheets;
        } else {
          updates.printMethod = '';
          delete updates.orderInput.dtfSheets;
          delete updates.orderInput.printMethod;
        }
        validateOrderInput(updates.orderInput);
        if (Number(updates.orderInput.quantity || 0) !== totalQuantity(updates.items)) throw new ActionValidationError('注文枚数と品目の枚数を揃えてください');
        asValidationError(() => calculateEstimate(updates.orderInput, state.estimateSettings || defaultEstimateSettings()));
        if (target.estimate && JSON.stringify(target.estimate.input) !== JSON.stringify(updates.orderInput)) {
          invalidateEstimate = true;
        }
      }
      const prevQty = totalQuantity(target.items);
      const nextQty = totalQuantity(updates.items);
      const prevOtherQtys = JSON.stringify((target.orderInput?.otherItems || []).map((entry) => ({ id: entry.id, q: Number(entry.quantity) })));
      const nextOtherQtys = JSON.stringify((updates.orderInput?.otherItems || []).map((entry) => ({ id: entry.id, q: Number(entry.quantity) })));
      const otherItemChanged = prevOtherQtys !== nextOtherQtys;
      if (prevQty !== nextQty || otherItemChanged) {
        updates.quantityChanged = { from: prevQty, to: nextQty, otherItemChanged, changedAt: now };
      } else {
        updates.quantityChanged = target.quantityChanged ?? null;
      }
      updates.progressAdjustment = target.progressAdjustment;
      updates.createdAt = target.createdAt;
      updates.deletedAt = target.deletedAt;
      ensureProgress(updates, completedForOrder(state, target.id));
      Object.assign(target, updates);
      if (invalidateEstimate) delete target.estimate;
      break;
    }
    case 'order.quantityChange.ack': {
      const target = requireOrder();
      target.quantityChanged = null;
      target.updatedAt = now;
      break;
    }
    case 'order.progress': {
      const target = requireOrder();
      const desired = quantity(action.completed);
      ensureProgress(target, desired);
      const workCount = state.sessions.filter((entry) => entry.orderId === target.id && entry.status === 'completed').reduce((sum, entry) => sum + entry.completedQuantity, 0);
      target.progressAdjustment = manualAdjustment(desired, workCount);
      target.updatedAt = now;
      break;
    }
    case 'order.delete': {
      const target = requireOrder();
      target.deletedAt = now;
      if (action.deleteHistory === true) {
        state.sessions = state.sessions.filter((entry) => entry.orderId !== target.id);
      }
      break;
    }
    case 'session.start': {
      const target = requireOrder();
      if (activeCount() >= MAX_ACTIVE_SESSIONS) throw new ActionValidationError('同時に開始できる作業は最大3件です');
      const people = positivePeople(target.orderInput?.workers ?? target.estimate?.input?.workers ?? action.people ?? workStaffCountForOrder(target, state.estimateSettings));
      state.sessions.push({
        id: action.id || crypto.randomUUID(), orderId: action.orderId, status: 'running',
        people, staffHelp: false, completedQuantity: null, memo: '',
        startedAt: now, completedAt: null, durationOverrideMs: null,
        segments: [{ startedAt: now, endedAt: null }], assistanceSegments: [], phaseTimers: {},
      });
      break;
    }
    case 'session.phase.start':
    case 'session.phase.pause': {
      const target = requireSession();
      if (!['adjustment', 'print', 'press'].includes(action.phase)) throw new ActionValidationError('作業工程が正しくありません');
      if (!['running', 'paused'].includes(target.status)) throw new ActionValidationError('作業タイマーは終了しています');
      target.phaseTimers ||= {};
      const timer = target.phaseTimers[action.phase] || { elapsedMs: 0, startedAt: null };
      if (action.type === 'session.phase.start') {
        if (timer.startedAt != null) throw new ActionValidationError('この工程は計測中です');
        timer.startedAt = now;
      } else {
        if (timer.startedAt == null) throw new ActionValidationError('この工程は計測されていません');
        timer.elapsedMs = phaseMilliseconds(timer);
        timer.startedAt = null;
      }
      target.phaseTimers[action.phase] = timer;
      break;
    }
    case 'session.phase.set': {
      const target = requireSession();
      if (!['adjustment', 'print', 'press'].includes(action.phase)) throw new ActionValidationError('作業工程が正しくありません');
      if (!['running', 'paused'].includes(target.status)) throw new ActionValidationError('作業タイマーは終了しています');
      const minutes = Number(action.minutes);
      if (action.minutes === '' || !Number.isFinite(minutes) || minutes < 0) throw new ActionValidationError('作業時間は0以上の数値で入力してください');
      target.phaseTimers ||= {};
      target.phaseTimers[action.phase] = { elapsedMs: minutes * 60_000, startedAt: null };
      break;
    }
    case 'session.assist.start': {
      const target = requireSession();
      if (target.status !== 'running') throw new ActionValidationError('作業中だけ職員補助を開始できます');
      target.assistanceSegments ||= [];
      if (target.assistanceSegments.some((segment) => segment.endedAt == null)) throw new ActionValidationError('職員補助はすでに計測中です');
      target.assistanceSegments.push({ startedAt: now, endedAt: null, people: positivePeople(action.people) });
      break;
    }
    case 'session.assist.stop': {
      const target = requireSession();
      const segment = target.assistanceSegments?.find((entry) => entry.endedAt == null);
      if (!segment) throw new ActionValidationError('計測中の職員補助がありません');
      segment.endedAt = now;
      target.staffHelp = true;
      break;
    }
    case 'session.pause': {
      const target = requireSession();
      if (target.status !== 'running') throw new ActionValidationError('実行中の作業だけ停止できます');
      target.segments.at(-1).endedAt = now;
      const assisting = target.assistanceSegments?.find((entry) => entry.endedAt == null);
      if (assisting) assisting.endedAt = now;
      target.status = 'paused';
      break;
    }
    case 'session.plate.set': {
      const target = requireSession();
      if (target.status !== 'paused') throw new ActionValidationError('製版タイマーを中断してから時間を入力してください');
      const minutes = Number(action.minutes);
      if (action.minutes === '' || !Number.isFinite(minutes) || minutes < 0) throw new ActionValidationError('作業時間は0以上の数値で入力してください');
      target.segments = [{ startedAt: now - minutes * 60_000, endedAt: now }];
      break;
    }
    case 'session.resume': {
      const target = requireSession();
      if (target.status !== 'paused') throw new ActionValidationError('停止中の作業だけ再開できます');
      target.segments.push({ startedAt: now, endedAt: null });
      target.status = 'running';
      break;
    }
    case 'session.finish': {
      const target = requireSession();
      if (!['running', 'paused'].includes(target.status)) throw new ActionValidationError('この作業は完了済みです');
      const linkedOrder = state.orders.find((entry) => entry.id === target.orderId);
      if (!linkedOrder || linkedOrder.deletedAt) throw new ActionValidationError('オーダーが見つかりません');
      if (target.status === 'running') target.segments.at(-1).endedAt = now;
      const assisting = target.assistanceSegments?.find((entry) => entry.endedAt == null);
      if (assisting) assisting.endedAt = now;
      for (const timer of Object.values(target.phaseTimers || {})) {
        timer.elapsedMs = phaseMilliseconds(timer);
        timer.startedAt = null;
      }
      target.status = 'finished';
      target.finishedAt = now;
      const input = structuredClone(linkedOrder.orderInput || linkedOrder.estimate?.input || {});
      input.workers = target.people;
      input.plateMinutes = Math.ceil(sessionDuration(target, now) / 60000);
      for (const [phase, key] of [['adjustment', 'adjustmentMinutes'], ['print', 'printMinutes'], ['press', 'pressMinutes']]) {
        input[key] = Math.ceil(phaseMilliseconds(target.phaseTimers?.[phase]) / 60000);
      }
      const settings = linkedOrder.estimate?.settings || state.estimateSettings || defaultEstimateSettings();
      linkedOrder.orderInput = input;
      try {
        const result = calculateEstimate(input, settings);
        linkedOrder.estimate = { input: structuredClone(input), settings: compactEstimateSettings(settings, result), result, updatedAt: now };
      } catch {
        // Timer data remains available even while the order details are incomplete.
      }
      linkedOrder.updatedAt = now;
      break;
    }
    // Existing clients may still submit the former combined completion action.
    case 'session.complete': {
      const target = requireSession();
      if (target.status === 'completed') throw new ActionValidationError('この作業は完了済みです');
      if (action.completedQuantity === '' || action.completedQuantity == null) throw new ActionValidationError('完了枚数を入力してください');
      const count = quantity(action.completedQuantity);
      const linkedOrder = state.orders.find((entry) => entry.id === target.orderId);
      if (!linkedOrder) throw new ActionValidationError('オーダーが見つかりません');
      if (!linkedOrder.deletedAt) ensureProgress(linkedOrder, completedForOrder(state, target.orderId) + count);
      if (target.status === 'running') target.segments.at(-1).endedAt = now;
      const assisting = target.assistanceSegments?.find((entry) => entry.endedAt == null);
      if (assisting) assisting.endedAt = now;
      target.status = 'completed';
      target.completedQuantity = count;
      target.staffHelp = Boolean(action.staffHelp) || assistanceDuration(target, now) > 0;
      target.memo = String(action.memo || '');
      target.completedAt = now;
      target.reviewedAt = null;
      if (!linkedOrder.deletedAt) linkedOrder.updatedAt = now;
      break;
    }
    case 'record.create': {
      const target = requireOrder();
      const input = target.orderInput || target.estimate?.input;
      if (!input) throw new ActionValidationError('注文内容を入力してください');
      try { validateOrderInput(input); }
      catch { throw new ActionValidationError('注文内容を入力してください'); }
      asValidationError(() => calculateEstimate(input, target.estimate?.settings || state.estimateSettings || defaultEstimateSettings()));
      const people = positivePeople(input.workers);
      const keys = isPlateOnly(input) ? ['plateMinutes'] : ['plateMinutes', 'adjustmentMinutes', 'printMinutes', 'pressMinutes'];
      const minutes = keys.map((key) => {
        if (input[key] === '' || input[key] == null) return 0;
        const value = Number(input[key]);
        if (!Number.isFinite(value) || value < 0) throw new ActionValidationError('各工程の作業時間は0以上の数値で入力してください');
        return value;
      });
      const totalMinutes = minutes.reduce((sum, value) => sum + value, 0);
      if (action.completedQuantity === '' || action.completedQuantity == null) throw new ActionValidationError(isPlateOnly(input) ? '完了版数を入力してください' : '完了枚数を入力してください');
      const count = quantity(action.completedQuantity);
      const absorbedAdjustment = Math.min(Math.max(0, target.progressAdjustment || 0), count);
      ensureProgress(target, completedForOrder(state, target.id) + count - absorbedAdjustment);
      if (absorbedAdjustment > 0) target.progressAdjustment = (target.progressAdjustment || 0) - absorbedAdjustment;
      const finished = [...state.sessions].reverse().find((entry) => entry.orderId === target.id && entry.status === 'finished');
      const record = finished || { id: action.id || crypto.randomUUID(), orderId: target.id, segments: [], assistanceSegments: [] };
      record.status = 'completed';
      record.completedQuantity = count;
      record.people = people;
      record.durationOverrideMs = totalMinutes * 60_000;
      record.phaseMinutes = Object.fromEntries(keys.map((key, index) => [key, minutes[index]]));
      record.staffHelp = assistanceDuration(record, now) > 0;
      record.memo = String(action.memo || '');
      record.completedAt = now;
      record.reviewedAt = null;
      if (!finished) state.sessions.push(record);
      target.updatedAt = now;
      break;
    }
    case 'session.review': {
      const target = requireSession();
      if (target.status !== 'completed') throw new ActionValidationError('完了した作業だけ確認できます');
      if (action.reviewed === false) {
        target.reviewedAt = null;
      } else {
        target.reviewedAt ||= now;
      }
      break;
    }
    case 'session.update': {
      const target = requireSession();
      if (target.status !== 'completed') throw new ActionValidationError('完了した作業だけ修正できます');
      const linkedOrder = state.orders.find((entry) => entry.id === target.orderId);
      if (!linkedOrder) throw new ActionValidationError('オーダーが見つかりません');
      const count = quantity(action.completedQuantity);
      if (!linkedOrder.deletedAt) ensureProgress(linkedOrder, completedForOrder(state, target.orderId) - target.completedQuantity + count);
      target.completedQuantity = count;
      target.people = positivePeople(action.people);
      target.staffHelp = Boolean(action.staffHelp) || assistanceDuration(target, now) > 0;
      target.memo = String(action.memo || '');
      if (action.durationOverrideMs != null) {
        const duration = Number(action.durationOverrideMs);
        if (!Number.isFinite(duration) || duration < 0) throw new ActionValidationError('作業時間が正しくありません');
        target.durationOverrideMs = duration;
      }
      if (!linkedOrder.deletedAt) linkedOrder.updatedAt = now;
      break;
    }
    case 'session.delete': {
      const target = requireSession();
      if (target.status !== 'completed') throw new ActionValidationError('完了した作業だけ削除できます');
      state.sessions = state.sessions.filter((entry) => entry.id !== target.id);
      const linkedOrder = state.orders.find((entry) => entry.id === target.orderId && !entry.deletedAt);
      if (linkedOrder) {
        const remainingWork = state.sessions
          .filter((entry) => entry.orderId === linkedOrder.id && entry.status === 'completed')
          .reduce((sum, entry) => sum + entry.completedQuantity, 0);
        linkedOrder.progressAdjustment = Math.max(linkedOrder.progressAdjustment || 0, -remainingWork);
        linkedOrder.updatedAt = now;
      }
      break;
    }
    default:
      throw new ActionValidationError('操作が見つかりません');
  }
  return state;
}

export function sessionDuration(session, now = Date.now()) {
  return session.durationOverrideMs == null ? activeMilliseconds(session.segments, now) : session.durationOverrideMs;
}

export function assistanceDuration(session, now = Date.now()) {
  return (session.assistanceSegments || []).reduce((sum, segment) => sum + Math.max(0, (segment.endedAt ?? now) - segment.startedAt), 0);
}

function normalizeOrder(input, now) {
  if (!input || !String(input.customerName || '').trim()) throw new ActionValidationError('顧客名を入力してください');
  if (!Array.isArray(input.items) || input.items.length === 0) throw new ActionValidationError('品目を1件以上入力してください');
  const items = input.items.map((item) => {
    const quantity = Number(item.quantity);
    const saleUnitYen = item.saleUnitYen == null || item.saleUnitYen === '' ? null : asValidationError(() => truncateYen(item.saleUnitYen));
    const costUnitYen = asValidationError(() => truncateYen(item.costUnitYen || 0));
    if ((saleUnitYen != null && saleUnitYen < 0) || costUnitYen < 0) throw new ActionValidationError('単価は0円以上で入力してください');
    return {
      ...item, id: item.id || crypto.randomUUID(), quantity, saleUnitYen, costUnitYen,
      saleYen: saleUnitYen == null ? asValidationError(() => truncateYen(item.saleYen || 0)) : asValidationError(() => truncateYen(saleUnitYen * quantity)),
    };
  });
  const total = asValidationError(() => totalQuantity(items));
  if (total === 0 && !isPlateOnly(input)) throw new ActionValidationError('総枚数は1枚以上にしてください');
  return {
    id: input.id || crypto.randomUUID(), customerName: String(input.customerName).trim(),
    content: String(input.content || ''), printMethod: String(input.printMethod || ''),
    dueDate: String(input.dueDate || ''), handoffDate: String(input.handoffDate || ''),
    items, costLines: (input.costLines || []).map((line) => ({ ...line, id: line.id || crypto.randomUUID(), amountYen: Math.trunc(Number(line.amountYen || 0)) })),
    ...(input.orderInput ? { orderInput: structuredClone(input.orderInput) } : {}),
    progressAdjustment: Number(input.progressAdjustment || 0),
    createdAt: input.createdAt || now, updatedAt: now, deletedAt: input.deletedAt || null,
  };
}
