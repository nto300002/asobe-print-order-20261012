import test from 'node:test';
import assert from 'node:assert/strict';
import {
  totalQuantity,
  orderTargetQuantity,
  orderUnit,
  progress,
  proposedProgress,
  manualAdjustment,
  canStartSession,
  activeMilliseconds,
  profitYen,
  perSheetCostYen,
  sheetsPerHour,
  applyCostSet,
  financialRows,
  isDueSoon,
  requiredUnitPriceYen,
} from '../lib/domain.mjs';

test('単価は両欄とも数値の入力を必須とし、0円は有効', () => {
  assert.equal(requiredUnitPriceYen('0'), 0);
  assert.equal(requiredUnitPriceYen('28'), 28);
  assert.throws(() => requiredUnitPriceYen(''), /単価を入力してください/);
  assert.throws(() => requiredUnitPriceYen(undefined), /単価を入力してください/);
  assert.throws(() => requiredUnitPriceYen('-1'), /0円以上/);
  assert.throws(() => requiredUnitPriceYen('abc'), /数値/);
});

test('品目の枚数から総枚数と進捗状態を求める', () => {
  assert.equal(totalQuantity([{ quantity: 3 }, { quantity: 7 }]), 10);
  assert.deepEqual(progress(10, 0), { text: '0/10枚済', state: '未着手' });
  assert.deepEqual(progress(10, 2), { text: '2/10枚済', state: '制作中' });
  assert.deepEqual(progress(10, 10), { text: '10/10枚済', state: '完了' });
});

test('製版のみの進捗は版数を単位にする', () => {
  const order = { items: [{ quantity: 0 }], orderInput: { kind: 'plate-only', plates: 2 } };
  assert.equal(orderTargetQuantity(order), 2);
  assert.equal(orderUnit(order), '版');
  assert.deepEqual(progress(orderTargetQuantity(order), 1, orderUnit(order)), { text: '1/2版済', state: '制作中' });
});

test('超過は保存せず、手動修正は作業実績を変えない', () => {
  assert.deepEqual(proposedProgress(10, 9, 2), { ok: false, code: 'PROGRESS_OVERFLOW' });
  assert.deepEqual(proposedProgress(11, 9, 2), { ok: true, completed: 11 });
  assert.equal(manualAdjustment(5, 3), 2);
});

test('停止中を含む未完了作業は最大3件', () => {
  assert.equal(canStartSession([{ status: 'running' }, { status: 'paused' }, { status: 'completed' }]), true);
  assert.equal(canStartSession([{ status: 'running' }, { status: 'paused' }, { status: 'running' }]), false);
});

test('停止時間を除き、ブラウザを閉じても開始時刻から復元する', () => {
  const segments = [
    { startedAt: 0, endedAt: 30 * 60_000 },
    { startedAt: 45 * 60_000, endedAt: null },
  ];
  assert.equal(activeMilliseconds(segments, 75 * 60_000), 60 * 60_000);
});

test('利益、円単位の切り捨て、枚数あたり原価を求める', () => {
  assert.equal(profitYen(8000, 5500), 2500);
  assert.equal(perSheetCostYen(1000, 3), 333);
});

test('1時間あたり枚数は小数第1位までで人数補正しない', () => {
  assert.equal(sheetsPerHour(20, 3 * 60 * 60_000), 6.6);
  assert.equal(sheetsPerHour(20, 0), null);
});

test('原価セット変更は明示的に対象を選んだオーダーだけに適用する', () => {
  const first = [{ name: '版', amount: 1000 }];
  const second = [{ name: '版', amount: 1000 }];
  const updatedSet = [{ name: '版', amount: 1200 }];
  assert.deepEqual(applyCostSet(first, updatedSet), [{ name: '版', amount: 1200 }]);
  assert.deepEqual(second, [{ name: '版', amount: 1000 }]);
});

test('色・インク・サイズ別の販売単価から原価単価を引き、枚数分の利益を計算する', () => {
  const rows = financialRows(
    [{ id: 'i1', modelNumber: '5001-01', colorName: 'ブラック', inkColor: 'ホワイト', size: 'S', quantity: 2, saleUnitYen: 500, costUnitYen: 20, material: 'Tシャツ' }],
    [{ id: 'c1', itemId: 'i1', name: '版代', amountYen: 100 }],
  );
  assert.equal(rows[0].saleUnitYen, 500);
  assert.equal(rows[0].costUnitYen, 20);
  assert.equal(rows[0].unitProfitYen, 480);
  assert.equal(rows[0].saleYen, 1000);
  assert.equal(rows[0].costYen, 40);
  assert.equal(rows[0].profitYen, 960);
  assert.equal(rows[1].profitYen, -100);
  assert.equal(rows.reduce((sum, row) => sum + row.profitYen, 0), 860);
});

test('旧形式の品目合計売値は編集まで金額を保持する', () => {
  const rows = financialRows([{ id: 'i1', quantity: 3, saleYen: 1000 }], []);
  assert.equal(rows[0].saleYen, 1000);
  assert.equal(rows[0].saleUnitYen, 1000 / 3);
});

test('同じ品番でもカラー・インク・サイズ別の単価を独立して計算する', () => {
  const rows = financialRows([
    { id: 's', modelNumber: '5001-01', colorName: 'ブラック', inkColor: '白', size: 'S', quantity: 1, saleUnitYen: 500, costUnitYen: 20 },
    { id: 'm', modelNumber: '5001-01', colorName: 'ネオン', inkColor: '黒', size: 'M', quantity: 2, saleUnitYen: 700, costUnitYen: 30 },
  ], []);
  assert.deepEqual(rows.map((row) => row.unitProfitYen), [480, 670]);
  assert.deepEqual(rows.map((row) => row.profitYen), [480, 1340]);
  assert.equal(rows[1].colorName, 'ネオン');
  assert.equal(rows[1].size, 'M');
});

test('納期が近い判定は今日から7日以内', () => {
  assert.equal(isDueSoon('2026-10-19', '2026-10-12'), true);
  assert.equal(isDueSoon('2026-10-20', '2026-10-12'), false);
  assert.equal(isDueSoon('2026-10-11', '2026-10-12'), false);
});
