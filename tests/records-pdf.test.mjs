import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, emptyState } from '../lib/actions.mjs';
import { buildRecordsReportData, pdfWithJpegs, RECORDS_PDF_COLUMNS } from '../lib/records-pdf.mjs';

const makeOrder = (id, customerName, quantity) => ({
  id,
  customerName,
  content: 'Tシャツ',
  printMethod: 'DTF',
  dueDate: '2026-12-10',
  handoffDate: '2026-12-12',
  items: [{ id: `${id}-i1`, quantity }],
  orderInput: {
    kind: 'print',
    printMethod: 'DTF',
    bodyId: '5001-white-s-xl',
    quantity,
    colors: 1,
    locations: 1,
    plates: 0,
    workers: 2,
    plateMinutes: 0,
    adjustmentMinutes: 15,
    printMinutes: 30,
    pressMinutes: 15,
    dtfSheets: [{ id: `${id}-s1`, name: 'A3', costYen: 1320, saleYen: 2000, quantity: 1 }],
  },
});

test('制作実績PDFの列構成から「確認状態」と「操作」が除外されている', () => {
  assert.equal(RECORDS_PDF_COLUMNS.length, 9);
  assert.ok(!RECORDS_PDF_COLUMNS.includes('確認状態'));
  assert.ok(!RECORDS_PDF_COLUMNS.includes('操作'));
});

test('全体および個別の制作実績レポートデータが正しく構築される', () => {
  let state = emptyState();
  state = applyAction(state, { type: 'order.create', order: makeOrder('o1', '顧客A', 4) }, 1000);
  state = applyAction(state, { type: 'estimate.save', orderId: 'o1', input: state.orders[0].orderInput }, 1100);
  state = applyAction(state, { type: 'record.create', id: 'r1', orderId: 'o1', completedQuantity: 4 }, 2000);

  state = applyAction(state, { type: 'order.create', order: makeOrder('o2', '顧客B', 10) }, 3000);
  state = applyAction(state, { type: 'estimate.save', orderId: 'o2', input: state.orders[1].orderInput }, 3100);
  state = applyAction(state, { type: 'record.create', id: 'r2', orderId: 'o2', completedQuantity: 5 }, 4000);

  // 全体レポート
  const allReport = buildRecordsReportData(state, '');
  assert.equal(allReport.scope, 'all');
  assert.equal(allReport.hourlyPerformance, null);
  assert.equal(allReport.rows.length, 2);
  assert.equal(allReport.rows[0].customerName, '顧客B'); // completedAt 降順
  assert.equal(allReport.rows[1].customerName, '顧客A');
  assert.equal(allReport.summary[0].value, '9 枚');

  // 個別レポート（顧客A）
  const singleReport = buildRecordsReportData(state, 'o1');
  assert.equal(singleReport.scope, 'order');
  assert.match(singleReport.title, /顧客A/);
  assert.ok(singleReport.hourlyPerformance);
  assert.equal(singleReport.hourlyPerformance.available, true);
  assert.equal(singleReport.rows.length, 1);
  assert.equal(singleReport.rows[0].customerName, '顧客A');
  assert.equal(singleReport.summary.some((s) => s.label === '1時間あたり'), true);
});

test('pdfWithJpegs は複数ページの有効なPDFバイナリを生成する', () => {
  const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = pdfWithJpegs([dummyJpeg, dummyJpeg]);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('/Im0'));
  assert.ok(text.includes('/Im1'));
  assert.ok(text.endsWith('%%EOF'));
});
