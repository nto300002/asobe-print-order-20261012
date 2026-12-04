import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, emptyState, filterOrders, completedForOrder, assistanceDuration, unreviewedSessions, workStatusForOrder } from '../lib/actions.mjs';
import { ActionValidationError } from '../lib/action-errors.mjs';
import { calculateEstimate } from '../lib/estimate.mjs';

const order = {
  id: 'o1', customerName: '顧客A', content: 'Tシャツ', printMethod: 'シルク',
  dueDate: '2026-10-20', handoffDate: '2026-10-21', items: [{ id: 'i1', quantity: 10, saleYen: 8000 }],
  costLines: [{ id: 'c1', name: '版', amountYen: 1000 }], progressAdjustment: 0,
};
const run = (state, action) => applyAction(state, action, 1000);

test('新規オーダーの基本情報は全項目必須', () => {
  for (const [key, label] of [['customerName', '顧客名'], ['content', '内容'], ['printMethod', 'プリント方法'], ['dueDate', '納期'], ['handoffDate', '引き渡し日']]) {
    assert.throws(() => run(emptyState(), { type: 'order.create', order: { ...order, [key]: '  ' } }), new RegExp(`${label}を入力してください`));
  }
});

test('見積設定のボディ販売単価は入力値を保持し、未指定時のみ仕入れ価格から算出して保存する', () => {
  const state = emptyState();
  const settings = structuredClone(state.estimateSettings);
  const sheet23 = settings.bodies.find((body) => body.id === 'sheet-row-23');
  assert.equal(sheet23.saleYen, 1253);
  settings.bodies[0].saleYen = '';
  const saved = run(state, { type: 'estimate.settings.save', settings });
  assert.equal(saved.estimateSettings.bodies[0].saleYen, 624);
  assert.equal(saved.estimateSettings.bodies.find((body) => body.id === 'sheet-row-23').saleYen, 1253);
  settings.bodies[0].saleYen = -1;
  assert.throws(() => run(state, { type: 'estimate.settings.save', settings }), /販売単価/);
  settings.bodies[0].saleYen = 623;
  settings.bodies[0].costYen = '';
  assert.throws(() => run(state, { type: 'estimate.settings.save', settings }), /仕入れ単価/);
});

test('販売単価と原価単価を品目ごとに保存し、旧形式の売値も維持する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  assert.equal(state.orders[0].items[0].saleYen, 8000);
  state = run(state, { type: 'order.update', orderId: 'o1', order: {
    ...state.orders[0],
    items: [{ ...state.orders[0].items[0], quantity: 2, saleUnitYen: 500, costUnitYen: 20 }],
  } });
  assert.equal(state.orders[0].items[0].saleUnitYen, 500);
  assert.equal(state.orders[0].items[0].costUnitYen, 20);
  assert.equal(state.orders[0].items[0].saleYen, 1000);
  state = run(state, { type: 'order.update', orderId: 'o1', order: {
    ...state.orders[0], content: 'ほかの項目だけ変更',
  } });
  assert.equal(state.orders[0].items[0].saleUnitYen, 500);
  assert.equal(state.orders[0].items[0].costUnitYen, 20);
  assert.equal(state.orders[0].items[0].saleYen, 1000);
});

test('オーダー作成と手動進捗修正は作業実績と独立する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'order.progress', orderId: 'o1', completed: 3 });
  assert.equal(state.orders[0].progressAdjustment, 3);
  assert.equal(state.sessions.length, 0);
});

test('新規注文の入力内容と材料を保存し、枚数を進捗に反映する', () => {
  const state = run(emptyState(), { type: 'order.create', order: {
    id: 'new-order', customerName: '顧客B', content: 'Tシャツ', printMethod: 'シルク', dueDate: '2026-10-20', handoffDate: '2026-10-21',
    items: [{ id: 'new-item', quantity: 2 }],
    orderInput: {
      bodyId: 'custom', body: { id: 'custom', name: '持ち込み', costYen: 0, saleYen: 0, memo: '' },
      quantity: 2, colors: 1, locations: 1, plates: 1, printUnitYen: 500,
      materials: [{ id: 'ink', name: 'インク代', unitYen: 30, formula: '単価 * 枚数', memo: '黒' }],
    },
  } });
  assert.equal(state.orders[0].orderInput.body.name, '持ち込み');
  assert.equal(state.orders[0].orderInput.materials[0].memo, '黒');
  assert.equal(completedForOrder(state, 'new-order'), 0);
  assert.equal(state.orders[0].items[0].quantity, 2);
});

test('その他原価を注文の作成・編集・見積保存に反映する', () => {
  const input = { bodyId: '5001-white-s-xl', quantity: 10, colors: 1, locations: 1, plates: 1,
    otherCosts: [{ id: 'shipping', name: '送料', amountYen: 800 }] };
  let state = run(emptyState(), { type: 'order.create', order: { ...order, orderInput: input } });
  assert.equal(state.orders[0].orderInput.otherCosts[0].amountYen, 800);
  state = run(state, { type: 'estimate.save', orderId: 'o1', input });
  assert.equal(state.orders[0].estimate.result.costs.otherCosts[0].amountYen, 800);
  const base = calculateEstimate({ ...input, otherCosts: [] }, state.estimateSettings);
  assert.equal(state.orders[0].estimate.result.costs.total, base.costs.total + 800);
  state = run(state, { type: 'order.update', orderId: 'o1', order: { ...state.orders[0], orderInput: { ...input, otherCosts: [{ id: 'shipping', name: '送料', amountYen: 1200 }] } } });
  assert.equal(state.orders[0].orderInput.otherCosts[0].amountYen, 1200);
  assert.throws(() => run(state, { type: 'estimate.save', orderId: 'o1', input: { ...input, otherCosts: [{ name: '送料', amountYen: -1 }] } }), /金額/);
});

test('複数ボディを注文と見積に保存し、品目の枚数も連動する', () => {
  const bodyLines = [
    { id: 'line-1', bodyId: '5001-white-s-xl', quantity: 2 },
    { id: 'line-2', bodyId: 'dry-tshirt', quantity: 3 },
  ];
  const orderInput = { bodyId: '5001-white-s-xl', quantity: 5, bodyLines, colors: 1, locations: 1, plates: 1 };
  let state = run(emptyState(), { type: 'order.create', order: {
    ...order, items: bodyLines.map(({ id, quantity }) => ({ id, quantity })), orderInput,
  } });
  assert.deepEqual(state.orders[0].items.map(({ quantity }) => quantity), [2, 3]);
  assert.equal(state.orders[0].orderInput.bodyLines.length, 2);
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: {
    ...orderInput, quantity: 6, bodyLines: [bodyLines[0], { ...bodyLines[1], quantity: 4 }],
  } });
  assert.deepEqual(state.orders[0].items.map(({ quantity }) => quantity), [2, 4]);
  assert.equal(state.orders[0].estimate.result.quantity, 6);
});

test('印刷込みでは枚数・色数・プリント箇所数を必須とし、版数0は許可する', () => {
  const fields = ['quantity', 'colors', 'locations'];
  for (const invalidField of fields) {
    const input = {
      bodyId: '5001-white-s-xl', quantity: 10, colors: 1, locations: 1, plates: 1,
    };
    for (const value of ['', '0']) {
      input[invalidField] = value;
      assert.throws(() => run(emptyState(), { type: 'order.create', order: {
        ...order, items: [{ id: 'i1', quantity: input.quantity }], orderInput: input,
      } }), /入力してください|1以上|総枚数/);
    }
  }
  const repeat = { bodyId: '5001-white-s-xl', quantity: 10, colors: 1, locations: 1, plates: 0, workers: 2,
    plateMinutes: 0, adjustmentMinutes: 1, printMinutes: 2, pressMinutes: 3 };
  let state = run(emptyState(), { type: 'order.create', order: { ...order, orderInput: repeat } });
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: repeat });
  assert.equal(state.orders[0].estimate.result.sales.plate, 0);
  state = run(state, { type: 'record.create', orderId: 'o1', completedQuantity: 1 });
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].completedQuantity, 1);
  assert.throws(() => run(emptyState(), { type: 'order.create', order: { ...order, orderInput: { ...repeat, plates: -1 } } }), /版数/);
});

test('製版のみは版数で進捗と制作実績を管理する', () => {
  const input = { kind: 'plate-only', quantity: 0, colors: 0, locations: 0, plates: 2, plateMinutes: 30, workers: 2 };
  let state = run(emptyState(), { type: 'order.create', order: {
    ...order, printMethod: '', items: [{ id: 'i1', quantity: 0 }], orderInput: input,
  } });
  assert.equal(state.orders[0].orderInput.plates, 2);
  state = run(state, { type: 'record.create', id: 'plate-record', orderId: 'o1', completedQuantity: 1 });
  assert.equal(completedForOrder(state, 'o1'), 1);
  assert.equal(workStatusForOrder(state, 'o1'), '着手中');
  assert.throws(() => run(state, { type: 'record.create', orderId: 'o1', completedQuantity: 2 }), /予定版数を超えています/);
  state = run(state, { type: 'record.create', id: 'plate-record-2', orderId: 'o1', completedQuantity: 1 });
  assert.equal(completedForOrder(state, 'o1'), 2);
  assert.equal(workStatusForOrder(state, 'o1'), '完了');
  assert.throws(() => run(state, { type: 'order.update', orderId: 'o1', order: {
    ...state.orders[0], orderInput: { ...input, plates: 1 },
  } }), /予定版数を超えています/);
  assert.throws(() => run(state, { type: 'order.update', orderId: 'o1', order: {
    ...state.orders[0], items: [{ id: 'i1', quantity: 2 }], orderInput: {
      bodyId: '5001-white-s-xl', quantity: 2, colors: 1, locations: 1, plates: 1,
    },
  } }), /種別は変更できません/);
});

test('4件目は停止中を含めて拒否する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  for (let i = 0; i < 3; i++) state = run(state, { type: 'session.start', id: `s${i}`, orderId: 'o1', people: 2 });
  state = run(state, { type: 'session.pause', sessionId: 's0' });
  assert.throws(() => run(state, { type: 'session.start', id: 's4', orderId: 'o1', people: 2 }), /最大3件/);
});

test('作業開始時はオーダー詳細の人数を採用し、既存作業の人数は維持する', () => {
  const state = emptyState();
  state.orders.push({ ...order, orderInput: { workers: 2 } });
  const started = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 9 });
  assert.equal(started.sessions[0].people, 2);
  started.orders[0].orderInput.workers = 3;
  const next = run(started, { type: 'session.start', id: 's2', orderId: 'o1' });
  assert.deepEqual(next.sessions.map((session) => session.people), [2, 3]);
  next.orders[0].orderInput.workers = 0;
  assert.throws(() => run(next, { type: 'session.start', id: 's3', orderId: 'o1' }), /作業人数/);
});

test('タイマー完了は工程時間と人数だけを反映し、制作実績を作らない', () => {
  const input = { bodyId: '5001-white-s-xl', quantity: 10, colors: 1, locations: 1, plates: 1, workers: 2, plateMinutes: 0 };
  let state = run(emptyState(), { type: 'order.create', order: { ...order, orderInput: input } });
  state = applyAction(state, { type: 'session.start', id: 'timer', orderId: 'o1' }, 1000);
  state = applyAction(state, { type: 'session.phase.start', sessionId: 'timer', phase: 'print' }, 2000);
  state = applyAction(state, { type: 'session.phase.pause', sessionId: 'timer', phase: 'print' }, 32000);
  state = applyAction(state, { type: 'session.phase.start', sessionId: 'timer', phase: 'print' }, 42000);
  state = applyAction(state, { type: 'session.phase.pause', sessionId: 'timer', phase: 'print' }, 72000);
  state = applyAction(state, { type: 'session.phase.set', sessionId: 'timer', phase: 'adjustment', minutes: 1 }, 72500);
  state = applyAction(state, { type: 'session.phase.set', sessionId: 'timer', phase: 'press', minutes: 3 }, 73000);
  state = applyAction(state, { type: 'session.finish', sessionId: 'timer' }, 121000);
  assert.equal(state.sessions[0].status, 'finished');
  assert.equal(completedForOrder(state, 'o1'), 0);
  assert.equal(unreviewedSessions(state).length, 0);
  assert.equal(state.orders[0].orderInput.workers, 2);
  assert.equal(state.orders[0].orderInput.plateMinutes, 2);
  assert.equal(state.orders[0].orderInput.printMinutes, 1);
  assert.equal(state.orders[0].orderInput.pressMinutes, 3);
  state = applyAction(state, { type: 'record.create', id: 'record', orderId: 'o1', completedQuantity: 4 }, 122000);
  assert.equal(state.sessions[0].status, 'completed');
  assert.equal(completedForOrder(state, 'o1'), 4);
  assert.equal(unreviewedSessions(state).length, 1);
});

test('制作実績には注文内容、人数、完了枚数を必須とし、各工程の未入力・0分を許容する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  assert.throws(() => run(state, { type: 'record.create', orderId: 'o1', completedQuantity: 1 }), /注文内容/);
  const input = { bodyId: '5001-white-s-xl', quantity: 10, colors: 1, locations: 1, plates: 1, workers: 2, plateMinutes: 1 };
  state = run(emptyState(), { type: 'order.create', order: { ...order, orderInput: input } });
  // 未入力の工程は 0 分として扱われ、記録できる
  let partialState = run(state, { type: 'record.create', id: 'partial', orderId: 'o1', completedQuantity: 1 });
  assert.equal(partialState.sessions[0].durationOverrideMs, 60000);
  assert.deepEqual(partialState.sessions[0].phaseMinutes, { plateMinutes: 1, adjustmentMinutes: 0, printMinutes: 0, pressMinutes: 0 });
  // 全工程が未入力または 0 分でも記録できる
  let zeroState = run(emptyState(), { type: 'order.create', order: { ...order, orderInput: { ...input, plateMinutes: '' } } });
  zeroState = run(zeroState, { type: 'record.create', id: 'zero', orderId: 'o1', completedQuantity: 1 });
  assert.equal(zeroState.sessions[0].durationOverrideMs, 0);
  assert.deepEqual(zeroState.sessions[0].phaseMinutes, { plateMinutes: 0, adjustmentMinutes: 0, printMinutes: 0, pressMinutes: 0 });
  // 0 分を含む組み合わせも記録できる
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: { ...input, adjustmentMinutes: 0, printMinutes: 1, pressMinutes: 1 } });
  let zeroAdjState = run(state, { type: 'record.create', id: 'zero-adj', orderId: 'o1', completedQuantity: 1 });
  assert.equal(zeroAdjState.sessions[0].durationOverrideMs, 180000);
  // 通常の全工程入力と完了枚数未入力チェック
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: { ...input, adjustmentMinutes: 1, printMinutes: 1, pressMinutes: 1 } });
  assert.throws(() => run(state, { type: 'record.create', orderId: 'o1' }), /完了枚数/);
  state = run(state, { type: 'record.create', id: 'manual', orderId: 'o1', completedQuantity: 1 });
  assert.equal(state.sessions[0].durationOverrideMs, 240000);
  assert.equal(state.sessions[0].people, 2);
  assert.equal(workStatusForOrder(state, 'o1'), '着手中');
});

test('注文内容が未入力でもタイマーは終了でき、実績の記録だけを拒否する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = applyAction(state, { type: 'session.start', id: 'timer', orderId: 'o1' }, 1000);
  state = applyAction(state, { type: 'session.finish', sessionId: 'timer' }, 61000);
  assert.equal(state.sessions[0].status, 'finished');
  assert.equal(state.orders[0].orderInput.plateMinutes, 1);
  assert.throws(() => run(state, { type: 'record.create', orderId: 'o1', completedQuantity: 1 }), /注文内容/);
});

test('製版時間は中断後に手入力でき、再開後の時間も加算する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = applyAction(state, { type: 'session.start', id: 'timer', orderId: 'o1' }, 1000);
  assert.throws(() => applyAction(state, { type: 'session.plate.set', sessionId: 'timer', minutes: 3 }, 2000), /中断/);
  state = applyAction(state, { type: 'session.pause', sessionId: 'timer' }, 2000);
  state = applyAction(state, { type: 'session.plate.set', sessionId: 'timer', minutes: 3 }, 3000);
  state = applyAction(state, { type: 'session.resume', sessionId: 'timer' }, 4000);
  state = applyAction(state, { type: 'session.finish', sessionId: 'timer' }, 64000);
  assert.equal(state.orders[0].orderInput.plateMinutes, 4);
});

test('作業の4状態はタイマー操作で切り替わり、手動実績だけでは完了にならない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  assert.equal(workStatusForOrder(state, 'o1'), '未着手');
  state = applyAction(state, { type: 'session.start', id: 'timer', orderId: 'o1' }, 1000);
  assert.equal(workStatusForOrder(state, 'o1'), '着手中');
  state = applyAction(state, { type: 'session.pause', sessionId: 'timer' }, 2000);
  assert.equal(workStatusForOrder(state, 'o1'), '中断');
  assert.deepEqual(filterOrders(state, { status: 'paused' }).map((entry) => entry.id), ['o1']);
  state = applyAction(state, { type: 'session.finish', sessionId: 'timer' }, 3000);
  assert.equal(workStatusForOrder(state, 'o1'), '完了');
});

test('作業人数の上限は6人', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 'six', orderId: 'o1', people: 6 });
  assert.equal(state.sessions[0].people, 6);
  assert.throws(() => run(state, { type: 'session.start', id: 'seven', orderId: 'o1', people: 7 }), /1〜6人/);
});

test('作業完了で進捗を加算し、超過なら状態を変えない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 8 });
  assert.equal(state.sessions[0].status, 'completed');
  assert.equal(state.sessions[0].completedQuantity, 8);
  state = run(state, { type: 'session.start', id: 's2', orderId: 'o1', people: 1 });
  assert.throws(() => run(state, { type: 'session.complete', sessionId: 's2', completedQuantity: 3 }), /総枚数を超えています/);
  assert.equal(state.sessions[1].status, 'running');
});

test('完了した制作実績は詳細確認まで未確認として数え、確認日時を保存する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  assert.equal(unreviewedSessions(state).length, 0);
  assert.throws(() => run(state, { type: 'session.review', sessionId: 's1' }), /完了した作業だけ確認/);
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 2 });
  assert.deepEqual(unreviewedSessions(state).map((entry) => entry.id), ['s1']);
  state = applyAction(state, { type: 'session.review', sessionId: 's1' }, 2000);
  assert.equal(state.sessions[0].reviewedAt, 2000);
  assert.equal(unreviewedSessions(state).length, 0);
  state = run(state, { type: 'session.update', sessionId: 's1', completedQuantity: 2, people: 1, memo: '確認後の修正' });
  assert.equal(state.sessions[0].reviewedAt, 2000);
});

test('確認日時のない既存の制作実績も未確認として扱い、削除後は数えない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 'legacy', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 'legacy', completedQuantity: 0 });
  delete state.sessions[0].reviewedAt;
  assert.equal(unreviewedSessions(state).length, 1);
  state = run(state, { type: 'session.delete', sessionId: 'legacy' });
  assert.equal(unreviewedSessions(state).length, 0);
});

test('定型入力セットの操作を受け付けず、既存オーダーの原価は維持する', () => {
  const state = run(emptyState(), { type: 'order.create', order });
  assert.equal('costSets' in emptyState(), false);
  for (const type of ['costSet.save', 'costSet.apply', 'costSet.delete']) {
    assert.throws(() => run(state, { type, orderId: 'o1', setId: 'set1', set: { name: '標準' } }), /操作が見つかりません/);
  }
  assert.equal(state.orders[0].costLines[0].amountYen, 1000);
});

test('削除したオーダーは一覧対象外になり、作業履歴は残る', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 2 });
  state = run(state, { type: 'order.delete', orderId: 'o1' });
  assert.ok(state.orders[0].deletedAt);
  assert.equal(state.sessions.length, 1);
});

test('制作実績の削除は対象記録だけを消して進捗を再計算する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 4 });
  state = run(state, { type: 'order.progress', orderId: 'o1', completed: 1 });
  state = run(state, { type: 'session.delete', sessionId: 's1' });
  assert.equal(state.sessions.length, 0);
  assert.equal(completedForOrder(state, 'o1'), 0);
  assert.throws(() => run(state, { type: 'session.delete', sessionId: 's1' }), /作業が見つかりません/);
});

test('オーダーと関連履歴の削除は他のオーダーの作業を残す', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'order.create', order: { ...order, id: 'o2', customerName: '顧客B' } });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.start', id: 's2', orderId: 'o2', people: 1 });
  state = run(state, { type: 'session.start', id: 's3', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 's3', completedQuantity: 2 });
  state = run(state, { type: 'order.delete', orderId: 'o1', deleteHistory: true });
  assert.ok(state.orders[0].deletedAt);
  assert.deepEqual(state.sessions.map((entry) => entry.id), ['s2']);
});

test('進行中の作業は制作履歴の行削除で消せない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  assert.throws(() => run(state, { type: 'session.delete', sessionId: 's1' }), /完了した作業だけ削除/);
  assert.equal(state.sessions.length, 1);
});

test('オーダーのみ削除した後も残した作業を完了・修正できる', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'order.delete', orderId: 'o1', deleteHistory: false });
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 2 });
  state = run(state, { type: 'session.update', sessionId: 's1', completedQuantity: 3, people: 1 });
  assert.equal(state.sessions[0].completedQuantity, 3);
  assert.ok(state.orders[0].deletedAt);
});

test('制作実績の修正で進捗を再計算し、超過は拒否する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 });
  state = run(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 2 });
  state = run(state, { type: 'session.update', sessionId: 's1', completedQuantity: 4, people: 2, staffHelp: true, memo: '修正', durationOverrideMs: 3_600_000 });
  assert.equal(completedForOrder(state, 'o1'), 4);
  assert.equal(state.sessions[0].durationOverrideMs, 3_600_000);
  assert.throws(() => run(state, { type: 'session.update', sessionId: 's1', completedQuantity: 11, people: 2 }), /総枚数を超えています/);
});

test('検索・絞り込み・並べ替えは保存状態を変えない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'order.create', order: { ...order, id: 'o2', customerName: '顧客B', dueDate: '2026-10-15' } });
  const before = structuredClone(state);
  assert.deepEqual(filterOrders(state, { query: '顧客B' }).map((entry) => entry.id), ['o2']);
  assert.deepEqual(filterOrders(state, { status: 'todo' }).map((entry) => entry.id), ['o2', 'o1']);
  assert.deepEqual(state, before);
});

test('見積を保存し、設定変更後も保存時の金額を維持する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  const settings = { ...state.estimateSettings, bodies: [{ id: 'b1', name: '5001', costYen: 441, saleYen: 880, memo: '' }] };
  state = run(state, { type: 'estimate.settings.save', settings });
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: { bodyId: 'b1', quantity: 2, colors: 1, locations: 1, plates: 1, plateMinutes: 15 } });
  assert.equal(state.orders[0].estimate.result.sales.total, 8760);
  assert.equal(state.orders[0].estimate.result.costs.total, 5198);
  assert.equal(state.orders[0].items[0].quantity, 2);
  state = run(state, { type: 'order.update', orderId: 'o1', order: { ...state.orders[0], content: '修正' } });
  assert.equal(state.orders[0].estimate.result.sales.total, 8760);
  state = run(state, { type: 'estimate.settings.save', settings: { ...settings, plateSaleYen: 9000 } });
  assert.equal(state.orders[0].estimate.result.sales.total, 8760);
  assert.equal(calculateEstimate(state.orders[0].estimate.input, state.orders[0].estimate.settings).sales.total, 8760);
});

test('見積保存時に旧定型セット項目を取り込まない', () => {
  const state = run(emptyState(), { type: 'order.create', order });
  const next = run(state, { type: 'estimate.save', orderId: 'o1', input: {
    bodyId: state.estimateSettings.bodies[0].id, quantity: 2, colors: 1, locations: 1, plates: 1,
    setId: 'old-set', extraLines: [{ name: '旧材料', amountYen: 50 }],
  } });
  assert.equal('setId' in next.orders[0].estimate.input, false);
  assert.equal('extraLines' in next.orders[0].estimate.input, false);
  assert.equal('extraLines' in next.orders[0].estimate.result.costs, false);
});

test('不正な材料式や枚数0の見積は保存されない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  const settings = { ...state.estimateSettings, bodies: [{ id: 'b1', name: '5001', costYen: 441, saleYen: 880, memo: '' }] };
  assert.throws(() => run(state, { type: 'estimate.settings.save', settings: { ...settings, materials: [{ id: 'bad', name: 'bad', unitYen: 1, formula: 'window.location' }] } }), /数式/);
  state = run(state, { type: 'estimate.settings.save', settings });
  assert.throws(() => run(state, { type: 'estimate.save', orderId: 'o1', input: { bodyId: 'b1', quantity: 0, colors: 1, locations: 1, plates: 1 } }), /枚数/);
  assert.equal(state.orders[0].estimate, undefined);
});

test('職員補助タイマーは途中参加と停止を計測し作業時間と分けて保持する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = applyAction(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 3 }, 1000);
  state = applyAction(state, { type: 'session.assist.start', sessionId: 's1', people: 1 }, 2000);
  state = applyAction(state, { type: 'session.assist.stop', sessionId: 's1' }, 32000);
  assert.equal(assistanceDuration(state.sessions[0]), 30000);
  assert.equal(state.sessions[0].assistanceSegments[0].people, 1);
  state = applyAction(state, { type: 'session.complete', sessionId: 's1', completedQuantity: 1 }, 62000);
  assert.equal(state.sessions[0].staffHelp, true);
});

test('注文の工程タイマーは開始・停止後も累積時間を保持する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = applyAction(state, { type: 'estimate.phase.start', orderId: 'o1', phase: 'print' }, 1000);
  state = applyAction(state, { type: 'estimate.phase.stop', orderId: 'o1', phase: 'print' }, 61000);
  assert.equal(state.orders[0].phaseTimers.print.elapsedMs, 60000);
  state = applyAction(state, { type: 'estimate.phase.start', orderId: 'o1', phase: 'print' }, 120000);
  state = applyAction(state, { type: 'estimate.phase.stop', orderId: 'o1', phase: 'print' }, 150000);
  assert.equal(state.orders[0].phaseTimers.print.elapsedMs, 90000);
});

test('DTFオーダーの作成・見積保存・制作実績記録が一連で動作する', () => {
  const baseSettings = emptyState().estimateSettings;
  const oppOnly = baseSettings.materials.filter((m) => m.id === 'opp');
  const dtfInput = {
    kind: 'print',
    printMethod: 'DTF',
    bodyId: '5001-white-s-xl',
    quantity: 4,
    colors: 1,
    locations: 1,
    plates: 0,
    workers: 2,
    materials: oppOnly,
    dtfSheets: [{ id: 's1', name: 'A3シート', costYen: 1320, saleYen: 2000, quantity: 1 }],
  };
  let state = run(emptyState(), {
    type: 'order.create',
    order: { ...order, printMethod: 'DTF', items: [{ id: 'i1', quantity: 4 }], orderInput: dtfInput },
  });
  assert.equal(state.orders[0].orderInput.printMethod, 'DTF');
  assert.equal(state.orders[0].orderInput.plates, 0);
  state = run(state, { type: 'estimate.save', orderId: 'o1', input: dtfInput });
  assert.equal(state.orders[0].estimate.result.sales.plate, 0);
  assert.equal(state.orders[0].estimate.result.sales.dtfSheet, 2000);
  assert.equal(state.orders[0].estimate.result.costs.dtfSheet, 1320);
  state = run(state, { type: 'record.create', id: 'dtf-rec', orderId: 'o1', completedQuantity: 4 });
  assert.equal(completedForOrder(state, 'o1'), 4);

  // シルクスクリーンへ切り替えた場合は残留 dtfSheets を除去して保存する
  const silkState = run(emptyState(), {
    type: 'order.create',
    order: {
      ...order,
      printMethod: 'シルクスクリーン',
      items: [{ id: 'i1', quantity: 4 }],
      orderInput: { ...dtfInput, printMethod: 'シルクスクリーン', plates: 1, dtfSheets: [{ id: 's1', name: '', unitYen: '', quantity: 1 }] },
    },
  });
  assert.equal(silkState.orders[0].orderInput.dtfSheets, undefined);
});

test('order.create / order.update ではクライアント由来の deletedAt 等を無視し、orderInput変更時は旧estimateを破棄する', () => {
  let state = run(emptyState(), {
    type: 'order.create',
    order: {
      ...order,
      deletedAt: 999999,
      createdAt: 123,
      progressAdjustment: 99,
      items: [{ id: 'i1', quantity: 2 }],
      orderInput: { bodyId: 'sheet-row-20', quantity: 2, colors: 1, locations: 1, plates: 1, plateMinutes: 10 },
    },
  });
  assert.equal(state.orders[0].deletedAt, null);
  assert.equal(state.orders[0].createdAt, 1000);
  assert.equal(state.orders[0].progressAdjustment, 0);

  state = run(state, {
    type: 'estimate.save',
    orderId: 'o1',
    input: { bodyId: 'sheet-row-20', quantity: 2, colors: 1, locations: 1, plates: 1, plateMinutes: 10 },
  });
  assert.ok(state.orders[0].estimate);
  assert.equal(state.orders[0].estimate.settings.bodies.length, 1);
  assert.equal(state.orders[0].estimate.settings.bodies[0].id, 'sheet-row-20');

  // editor 相当の order.update に deletedAt を混ぜても論理削除されず、orderInput 変更で旧 estimate は破棄される
  state = run(state, {
    type: 'order.update',
    orderId: 'o1',
    order: {
      ...state.orders[0],
      deletedAt: 555555,
      items: [{ id: 'i1', quantity: 5 }],
      orderInput: { bodyId: 'sheet-row-20', quantity: 5, colors: 1, locations: 1, plates: 1, plateMinutes: 10 },
    },
  });
  assert.equal(state.orders[0].deletedAt, null);
  assert.equal(state.orders[0].estimate, undefined);
});

test('ドメインバリデーションエラーは ActionValidationError として投げられ、未知の設定キーは保存しない', () => {
  const state = emptyState();
  const settings = structuredClone(state.estimateSettings);
  settings.maliciousKey = 'should-be-stripped';
  const saved = run(state, { type: 'estimate.settings.save', settings });
  assert.equal('maliciousKey' in saved.estimateSettings, false);

  const badSettings = structuredClone(state.estimateSettings);
  badSettings.bodies[0].costYen = -10;
  assert.throws(
    () => run(state, { type: 'estimate.settings.save', settings: badSettings }),
    (error) => error instanceof ActionValidationError,
  );
});

test('注文内容の「その他」明細（自由入力）が売上・原価に計上され、枚数変更で quantityChanged が記録・確認解除できる', () => {
  let state = run(emptyState(), {
    type: 'order.create',
    order: {
      ...order,
      items: [{ id: 'i1', quantity: 35 }],
      orderInput: {
        bodyId: 'sheet-row-20',
        quantity: 35,
        colors: 1,
        locations: 1,
        plates: 1,
        plateMinutes: 10,
        otherItems: [{ id: 'oth-1', name: '梱包・OPP袋', quantity: 15, costYen: 0, saleYen: 150, memo: '20枚超過分' }],
      },
    },
  });
  assert.equal(state.orders[0].quantityChanged, null);
  state = run(state, {
    type: 'estimate.save',
    orderId: 'o1',
    input: state.orders[0].orderInput,
  });
  // その他明細の売上150円のみ加算（枚数15は進捗やプリント枚数35には含めない）
  assert.equal(state.orders[0].estimate.result.quantity, 35);
  assert.equal(state.orders[0].estimate.result.sales.otherItem, 150);
  assert.equal(state.orders[0].estimate.result.costs.otherItem, 0);

  // 注文枚数を 35 -> 40 に変更すると quantityChanged が記録される
  state = run(state, {
    type: 'order.update',
    orderId: 'o1',
    order: {
      ...state.orders[0],
      items: [{ id: 'i1', quantity: 40 }],
      orderInput: { ...state.orders[0].orderInput, quantity: 40 },
    },
  });
  assert.equal(state.orders[0].quantityChanged.from, 35);
  assert.equal(state.orders[0].quantityChanged.to, 40);

  // 確認解除アクションでクリアされる
  state = run(state, { type: 'order.quantityChange.ack', orderId: 'o1' });
  assert.equal(state.orders[0].quantityChanged, null);
});
