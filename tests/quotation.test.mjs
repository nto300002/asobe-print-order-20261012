import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultEstimateSettings, calculateEstimate } from '../lib/estimate.mjs';
import { quotationAmounts, quotationForOrder, quotationPerPiece } from '../lib/quotation.mjs';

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
  assert.equal(quotationPerPiece(quote), Math.round(quote.amounts.total / result.quantity));
});

test('1枚あたりの税込見積額は円単位で四捨五入し、枚数がない場合は表示しない', () => {
  assert.equal(quotationPerPiece({ input: {}, result: { quantity: 2 }, amounts: { total: 111 } }), 56);
  assert.equal(quotationPerPiece({ input: {}, result: { quantity: 0 }, amounts: { total: 111 } }), null);
});

test('製版のみの見積書には製版売上だけを計上する', () => {
  const settings = defaultEstimateSettings();
  const input = { kind: 'plate-only', quantity: 0, colors: 0, locations: 0, plates: 2 };
  const quote = quotationForOrder({ customerName: '製版', orderInput: input }, settings);
  assert.equal(quote.result.sales.total, 12000);
  assert.equal(quote.result.sales.body, 0);
  assert.equal(quote.result.sales.print, 0);
  assert.deepEqual(quote.amounts, { subtotal: 12000, tax: 1200, total: 13200 });
  assert.equal(quotationPerPiece(quote), null);
});

test('DTFオーダーの見積書はDTFシート代を売上に含め、dtfSheets未設定でも算出できる', () => {
  const settings = defaultEstimateSettings();
  const oppOnly = settings.materials.filter((m) => m.id === 'opp');
  const input = {
    bodyId: settings.bodies[0].id,
    quantity: 4,
    colors: 1,
    locations: 1,
    plates: 0,
    materials: oppOnly,
    dtfSheets: [{ id: 's1', name: 'A3', unitYen: 1320, quantity: 2 }],
  };
  const quote = quotationForOrder({ customerName: 'DTF顧客', printMethod: 'DTF', orderInput: input }, settings);
  assert.equal(quote.result.sales.plate, 0);
  assert.equal(quote.result.sales.dtfSheet, 2640);
  assert.equal(quote.amounts.subtotal, Math.round(quote.result.sales.total));
  assert.ok(quotationPerPiece(quote) > 0);

  const legacyQuote = quotationForOrder({
    customerName: '旧DTF顧客',
    printMethod: 'DTF',
    orderInput: { bodyId: settings.bodies[0].id, quantity: 4, colors: 1, locations: 1, plates: 0 },
  }, settings);
  assert.equal(legacyQuote.result.sales.dtfSheet, 0);
  assert.equal(legacyQuote.result.sales.plate, 0);

  // 旧データで plates=1 のまま保存された saved.result（製版代6000円含む）がある場合も再計算し内訳と合計を一致させる
  const staleInput = { bodyId: settings.bodies[0].id, quantity: 4, colors: 1, locations: 1, plates: 1 };
  const staleSavedResult = calculateEstimate(staleInput, settings);
  assert.equal(staleSavedResult.sales.plate, 6000);
  const reconciledQuote = quotationForOrder({
    customerName: '旧DTF版数あり顧客',
    printMethod: 'DTF',
    orderInput: staleInput,
    estimate: { input: staleInput, settings, result: staleSavedResult },
  }, settings);
  assert.equal(reconciledQuote.result.sales.plate, 0);
  assert.equal(reconciledQuote.result.sales.dtfSheet, 0);
  assert.equal(
    reconciledQuote.result.sales.total,
    reconciledQuote.result.sales.body + reconciledQuote.result.sales.dtfSheet + reconciledQuote.result.sales.print,
  );
});
