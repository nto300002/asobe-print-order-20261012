import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, emptyState, unreviewedSessions, workStatusForOrder } from '../lib/actions.mjs';
import { formatProgressStatus, getOrderProgressSteps, getOrderReviewStatus } from '../lib/order-progress-steps.mjs';

const order = {
  id: 'o1',
  customerName: '進捗検証顧客',
  content: 'パーカー',
  printMethod: 'DTF',
  dueDate: '2026-12-10',
  handoffDate: '2026-12-12',
  items: [{ id: 'i1', quantity: 4 }],
  orderInput: {
    kind: 'print',
    printMethod: 'DTF',
    bodyId: '5001-white-s-xl',
    quantity: 4,
    colors: 1,
    locations: 1,
    plates: 0,
    workers: 2,
    dtfSheets: [{ id: 's1', name: 'A3', costYen: 1320, saleYen: 2000, quantity: 1 }],
  },
};

test('タイマーを動作させずに指定枚数を完了保存しても作業完了になり、4ステップが順に遷移する', () => {
  let state = applyAction(emptyState(), { type: 'order.create', order }, 1000);
  // Step 1: 未着手
  assert.equal(workStatusForOrder(state, 'o1'), '未着手');
  assert.equal(formatProgressStatus('未着手'), '未着手');
  assert.equal(getOrderReviewStatus(state, state.orders[0]), null);
  let steps = getOrderProgressSteps('未着手', null);
  assert.equal(steps.currentStep, 1);
  assert.equal(steps.steps[0].state, 'active');

  // Step 2: 一部進捗（2/4枚）→ 着手中
  state = applyAction(state, { type: 'order.progress', orderId: 'o1', completed: 2 }, 2000);
  assert.equal(workStatusForOrder(state, 'o1'), '着手中');
  assert.equal(getOrderReviewStatus(state, state.orders[0]), null);
  steps = getOrderProgressSteps('着手中', null);
  assert.equal(steps.currentStep, 2);
  assert.equal(steps.steps[0].state, 'done');
  assert.equal(steps.steps[1].state, 'active');

  // Step 3: 指定枚数（4/4枚）を完了保存 → タイマー未作動でも「作業完了」＆「実績未確認」
  state = applyAction(state, { type: 'order.progress', orderId: 'o1', completed: 4 }, 3000);
  assert.equal(workStatusForOrder(state, 'o1'), '完了');
  assert.equal(formatProgressStatus('完了'), '作業完了');
  assert.equal(getOrderReviewStatus(state, state.orders[0]), '実績未確認');
  steps = getOrderProgressSteps('完了', '実績未確認');
  assert.equal(steps.currentStep, 3);
  assert.equal(steps.steps[2].state, 'active');

  // 制作実績を記録（未確認のまま、手動進捗 4 枚と重複計上せずそのまま記録できる）
  state = applyAction(state, { type: 'record.create', id: 'rec1', orderId: 'o1', completedQuantity: 4 }, 4000);
  assert.equal(workStatusForOrder(state, 'o1'), '完了');
  assert.equal(getOrderReviewStatus(state, state.orders[0]), '実績未確認');
  assert.equal(unreviewedSessions(state).length, 1);

  // Step 4: 確認済みに切り替え → 「実績確認済」＆ Step 4
  state = applyAction(state, { type: 'session.review', sessionId: 'rec1', reviewed: true }, 5000);
  assert.equal(getOrderReviewStatus(state, state.orders[0]), '実績確認済');
  assert.equal(unreviewedSessions(state).length, 0);
  steps = getOrderProgressSteps('完了', '実績確認済');
  assert.equal(steps.currentStep, 4);
  assert.ok(steps.steps.every((s) => s.state === 'done'));

  // プルダウンで「未確認」に戻す → 再び「実績未確認」＆未確認リストに 1 件
  state = applyAction(state, { type: 'session.review', sessionId: 'rec1', reviewed: false }, 6000);
  assert.equal(getOrderReviewStatus(state, state.orders[0]), '実績未確認');
  assert.equal(unreviewedSessions(state).length, 1);
});
