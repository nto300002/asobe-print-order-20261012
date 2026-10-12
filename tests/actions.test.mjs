import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, emptyState, filterOrders, completedForOrder } from '../lib/actions.mjs';

const order = {
  id: 'o1', customerName: '顧客A', content: 'Tシャツ', printMethod: 'シルク',
  dueDate: '2026-10-20', handoffDate: '', items: [{ id: 'i1', quantity: 10, saleYen: 8000 }],
  costLines: [{ id: 'c1', name: '版', amountYen: 1000 }], progressAdjustment: 0,
};
const run = (state, action) => applyAction(state, action, 1000);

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

test('4件目は停止中を含めて拒否する', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  for (let i = 0; i < 3; i++) state = run(state, { type: 'session.start', id: `s${i}`, orderId: 'o1', people: 2 });
  state = run(state, { type: 'session.pause', sessionId: 's0' });
  assert.throws(() => run(state, { type: 'session.start', id: 's4', orderId: 'o1', people: 2 }), /最大3件/);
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

test('原価セットの編集は既存オーダーを変えず、適用時だけ変える', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'costSet.save', set: { id: 'set1', name: '標準', lines: [{ id: 'l1', name: '版', amountYen: 1200 }] } });
  assert.equal(state.orders[0].costLines[0].amountYen, 1000);
  state = run(state, { type: 'costSet.apply', orderId: 'o1', setId: 'set1' });
  assert.equal(state.orders[0].costLines[0].amountYen, 1200);
});

test('素材セットの削除は対象セットだけを消し適用済みオーダーを変えない', () => {
  let state = run(emptyState(), { type: 'order.create', order });
  state = run(state, { type: 'costSet.save', set: { id: 'set1', name: '標準', lines: [{ id: 'l1', name: '版', amountYen: 1200 }] } });
  state = run(state, { type: 'costSet.save', set: { id: 'set2', name: '予備', lines: [{ id: 'l2', name: 'インク', amountYen: 300 }] } });
  state = run(state, { type: 'costSet.apply', orderId: 'o1', setId: 'set1' });
  state = run(state, { type: 'costSet.delete', setId: 'set1' });
  assert.deepEqual(state.costSets.map((entry) => entry.id), ['set2']);
  assert.equal(state.orders[0].costLines[0].amountYen, 1200);
  assert.throws(() => run(state, { type: 'costSet.delete', setId: 'set1' }), /見つかりません/);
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
