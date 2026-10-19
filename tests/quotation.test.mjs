import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultEstimateSettings, calculateEstimate } from '../lib/estimate.mjs';
import { quotationAmounts, quotationForOrder } from '../lib/quotation.mjs';

test('税抜合計に標準税率10%を適用し、税額の1円未満を切り捨てる', () => {
  assert.deepEqual(quotationAmounts({ total: 8760 }), { subtotal: 8760, tax: 876, total: 9636 });
  assert.deepEqual(quotationAmounts({ total: 101 }), { subtotal: 101, tax: 10, total: 111 });
});

test('保存済みオーダーのお見積もりは詳細画面と同じ売上を使う', () => {
  const settings = defaultEstimateSettings();
  const input = { bodyId: settings.bodies[0].id, quantity: 2, colors: 1, locations: 1, plates: 1, plateMinutes: 0 };
  const result = calculateEstimate(input, settings);
  const order = { customerName: 'テスト', orderInput: input, estimate: { input, settings, result } };
  const quote = quotationForOrder(order, defaultEstimateSettings());
  assert.equal(quote.result.sales.total, result.sales.total);
  assert.equal(quote.amounts.total, Math.round(result.sales.total) + Math.floor(Math.round(result.sales.total) * 0.1));
});
