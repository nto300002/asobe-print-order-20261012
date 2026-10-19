import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrderHourlyPerformance } from '../lib/performance.mjs';

const order = {
  id: 'o1',
  estimate: {
    result: { grossProfit: 3000 },
    settings: { workers: 4, targetHourlyYen: 1000 },
    input: { adjustmentMinutes: 15 },
  },
};

const sessions = [
  { id: 's1', orderId: 'o1', status: 'completed', durationOverrideMs: 30 * 60000, people: 2, assistanceSegments: [{ startedAt: 0, endedAt: 30 * 60000, people: 1 }] },
  { id: 's2', orderId: 'o1', status: 'completed', durationOverrideMs: 15 * 60000, people: 1 },
  { id: 'other', orderId: 'o2', status: 'completed', durationOverrideMs: 60 * 60000, people: 10 },
];

test('同じ注文の制作記録を合算し、職員補助と工程時間を含めて目標時給を判定する', () => {
  const result = getOrderHourlyPerformance(order, sessions);
  assert.equal(result.reason, null);
  assert.equal(result.actual.staffHours, 2.25);
  assert.equal(result.actual.assistanceHours, 0.5);
  assert.equal(result.actual.personHours, 2.75);
  assert.equal(result.actual.met, true);
});

test('旧記録の補助時間が不明なら判定せず、見積や作業時間がない場合も未算出にする', () => {
  assert.equal(getOrderHourlyPerformance(order, [{ ...sessions[0], staffHelp: true, assistanceSegments: [] }]).actual, null);
  assert.equal(getOrderHourlyPerformance(null, sessions).actual, null);
  assert.equal(getOrderHourlyPerformance({ ...order, estimate: { ...order.estimate, input: {} } }, []).actual.met, null);
});

test('オーダー詳細の人数を明示した工程の実績人時に使う', () => {
  const updated = { ...order, estimate: { ...order.estimate, input: { adjustmentMinutes: 15, workers: 2 } } };
  const result = getOrderHourlyPerformance(updated, []);
  assert.equal(result.actual.staffHours, 0.5);
});

test('新しい制作実績では工程時間を二重に加算しない', () => {
  const result = getOrderHourlyPerformance(order, [{
    id: 'new', orderId: 'o1', status: 'completed', people: 2,
    durationOverrideMs: 30 * 60000, phaseMinutes: { plateMinutes: 15, adjustmentMinutes: 15, printMinutes: 0, pressMinutes: 0 },
  }]);
  assert.equal(result.actual.staffHours, 1);
});

test('製版のみの製版時間を実績人時に反映する', () => {
  const plateOrder = { ...order, estimate: {
    ...order.estimate,
    input: { kind: 'plate-only', plateMinutes: 30, workers: 2 },
  } };
  const result = getOrderHourlyPerformance(plateOrder, []);
  assert.equal(result.actual.staffHours, 1);
  assert.equal(result.actual.hourlyYen, 3000);
});
