import test from 'node:test';
import assert from 'node:assert/strict';
import {
  totalQuantity,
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
} from '../lib/domain.mjs';

test('品目の枚数から総枚数と進捗状態を求める', () => {
  assert.equal(totalQuantity([{ quantity: 3 }, { quantity: 7 }]), 10);
  assert.deepEqual(progress(10, 0), { text: '0/10枚済', state: '未着手' });
  assert.deepEqual(progress(10, 2), { text: '2/10枚済', state: '制作中' });
  assert.deepEqual(progress(10, 10), { text: '10/10枚済', state: '完了' });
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

test('品目ごとの利益セルと共通原価行を計算する', () => {
  const rows = financialRows(
    [{ id: 'i1', modelNumber: 'TS-100', saleYen: 8000, material: 'Tシャツ' }],
    [{ id: 'c1', itemId: 'i1', amountYen: 1200 }, { id: 'c2', itemId: '', name: '版代', amountYen: 500 }],
  );
  assert.equal(rows[0].profitYen, 6800);
  assert.equal(rows[1].profitYen, -500);
  assert.equal(rows.reduce((sum, row) => sum + row.profitYen, 0), 6300);
});

test('納期が近い判定は今日から7日以内', () => {
  assert.equal(isDueSoon('2026-10-19', '2026-10-12'), true);
  assert.equal(isDueSoon('2026-10-20', '2026-10-12'), false);
  assert.equal(isDueSoon('2026-10-11', '2026-10-12'), false);
});
