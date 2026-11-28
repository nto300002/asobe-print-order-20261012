import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, emptyState } from '../lib/actions.mjs';
import { assertApprovedState } from '../lib/export-policy.ts';

const order = {
  id: 'o1', customerName: '検証用', content: '印刷', printMethod: 'シルク',
  dueDate: '2026-11-28', handoffDate: '2026-11-29',
  items: [{ id: 'i1', quantity: 1, saleYen: 100 }],
  costLines: [], progressAdjustment: 0,
};

test('アプリが保存する注文・作業工程タイマーを業務データとして出力できる', () => {
  let state = applyAction(emptyState(), { type: 'order.create', order }, 1000);
  state = applyAction(state, { type: 'estimate.phase.start', orderId: 'o1', phase: 'adjustment' }, 2000);
  state = applyAction(state, { type: 'estimate.phase.stop', orderId: 'o1', phase: 'adjustment' }, 3000);
  state = applyAction(state, { type: 'session.start', id: 's1', orderId: 'o1', people: 1 }, 4000);
  state = applyAction(state, { type: 'session.phase.set', sessionId: 's1', phase: 'press', minutes: 5 }, 5000);
  assert.doesNotThrow(() => assertApprovedState(state));
});

test('工程タイマー内の未知のキーは引き続き拒否する', () => {
  const state = emptyState();
  state.sessions = [{ phaseTimers: { secret: { elapsedMs: 1, startedAt: null } } }];
  assert.throws(() => assertApprovedState(state), /Unapproved JSON key at \$\.sessions\[\]\.phaseTimers\.secret/);
});
