import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatedBodySaleYen, calculateEstimate, calculateActualHourly, catalogBodies, defaultEstimateSettings, evaluateMaterialFormula, includeCatalogBodies, recalculateEstimateWork } from '../lib/estimate.mjs';

test('ボディ販売単価の自動計算は仕入れ単価の2倍を返し、不正な入力を拒否する', () => {
  assert.equal(calculatedBodySaleYen(441), 882);
  assert.equal(calculatedBodySaleYen(13), 26);
  assert.equal(calculatedBodySaleYen(800), 1600);
  assert.equal(calculatedBodySaleYen(0), 0);
  assert.throws(() => calculatedBodySaleYen(-1), /仕入れ単価/);
  assert.throws(() => calculatedBodySaleYen(1.5), /仕入れ単価/);
});

const settings = () => ({ ...defaultEstimateSettings(), bodies: [{ id: 'b1', name: '5001 白 S〜XL', costYen: 441, saleYen: 880, memo: '' }] });
const input = (quantity = 2) => ({ bodyId: 'b1', quantity, colors: 1, locations: 1, plates: 1, plateMinutes: 15 });

test('指定シートの48種類と持ち込み1種類（計49種類）をよく使うボディに登録し、シート売値とメモを反映する', () => {
  const defaults = defaultEstimateSettings();
  assert.equal(catalogBodies().length, 48);
  assert.equal(defaults.bodies.length, 49);
  assert.equal(new Set(defaults.bodies.map(({ id }) => id)).size, 49);
  assert.equal(defaults.bodies.find(({ id }) => id === 'heavyweight'), undefined);
  assert.deepEqual(defaults.bodies.slice(-1).map(({ name, costYen, saleYen, memo }) => ({ name, costYen, saleYen, memo })), [
    { name: '持ち込み（ボディなし）', costYen: 0, saleYen: 0, memo: '' },
  ]);
  assert.deepEqual(defaults.bodies.find(({ id }) => id === 'sheet-row-18'), { id: 'sheet-row-18', name: '5900-01 / ホワイト・カラー / S〜XL', costYen: 312, saleYen: 623, memo: '参考上代×0.7' });
  assert.deepEqual(defaults.bodies.find(({ id }) => id === 'sheet-row-19'), { id: 'sheet-row-19', name: '5900-01 / ホワイト・カラー / XXL〜4XL', costYen: 350, saleYen: 700, memo: '参考上代×0.7' });
  assert.deepEqual(defaults.bodies.find(({ id }) => id === 'sheet-row-23'), { id: 'sheet-row-23', name: '5001-01 / カラー / XXL', costYen: 627, saleYen: 1253, memo: '参考上代×0.7' });
  assert.deepEqual(defaults.bodies.find(({ id }) => id === 'sheet-row-69'), { id: 'sheet-row-69', name: '5620-01 / アッシュ / XXL', costYen: 2569, saleYen: 5138, memo: '参考上代×0.7' });
  assert.equal(calculateEstimate({ ...input(), bodyId: 'sheet-row-20' }, defaults).sales.body, 1764);
  assert.equal(calculateEstimate({ ...input(), bodyId: '5001-white-s-xl' }, defaults).sales.body, 1764);
});

test('登録済み設定へのシート追加・v1→v4移行は重複6件とヘビーウェイトを削除し、削除済みシート候補を復活させずカスタム編集を保護する', () => {
  const previous = {
    ...defaultEstimateSettings(),
    bodyCatalogVersion: undefined,
    bodies: [
      { id: '5001-white-s-xl', name: '5001 白 S〜XL', costYen: 441, saleYen: 880, memo: '参考上代×35%' },
      { id: 'heavyweight', name: 'ヘビーウェイト', costYen: 800, saleYen: 1100, memo: '仕入れ値は仮' },
      { id: 'customer-supplied', name: '持ち込み（ボディなし）', costYen: 0, saleYen: 0, memo: '' },
    ],
  };
  const imported = includeCatalogBodies(previous);
  assert.equal(imported.bodyCatalogVersion, 4);
  assert.equal(imported.bodies.length, 49);
  assert.equal(imported.bodies.find(({ id }) => id === '5001-white-s-xl'), undefined);
  assert.equal(imported.bodies.find(({ id }) => id === 'heavyweight'), undefined);
  assert.equal(includeCatalogBodies(imported), imported);
  const removed = { ...imported, bodies: imported.bodies.filter(({ id }) => id !== 'sheet-row-18') };
  assert.equal(includeCatalogBodies(removed), removed);

  const v1Settings = {
    ...defaultEstimateSettings(),
    bodyCatalogVersion: 1,
    bodies: [
      { id: '5001-white-s-xl', name: '5001 白 S〜XL', costYen: 441, saleYen: 1080, memo: '参考上代×35%' },
      { id: 'dry-tshirt', name: 'ドライTシャツ', costYen: 312, saleYen: 764, memo: '参考上代×35%' },
      { id: 'heavyweight', name: 'ヘビーウェイト', costYen: 800, saleYen: 1100, memo: '仕入れ値は仮' },
      { id: 'sheet-row-19', name: '5900-01 / ホワイト・カラー / XXL〜4XL', costYen: 350, saleYen: 857, memo: '' },
      { id: 'sheet-row-20', name: '5001-01 / ホワイト / S〜XL', costYen: 500, saleYen: 1225, memo: '独自メモ' },
    ],
  };
  const migrated = includeCatalogBodies(v1Settings);
  assert.equal(migrated.bodyCatalogVersion, 4);
  assert.equal(migrated.bodies.length, 2);
  assert.equal(migrated.bodies.find(({ id }) => id === '5001-white-s-xl'), undefined);
  assert.equal(migrated.bodies.find(({ id }) => id === 'dry-tshirt'), undefined);
  assert.equal(migrated.bodies.find(({ id }) => id === 'heavyweight'), undefined);
  assert.equal(migrated.bodies.find(({ id }) => id === 'sheet-row-18'), undefined);
  assert.deepEqual(migrated.bodies.find(({ id }) => id === 'sheet-row-19'), { id: 'sheet-row-19', name: '5900-01 / ホワイト・カラー / XXL〜4XL', costYen: 350, saleYen: 700, memo: '参考上代×0.7' });
  assert.deepEqual(migrated.bodies.find(({ id }) => id === 'sheet-row-20'), { id: 'sheet-row-20', name: '5001-01 / ホワイト / S〜XL', costYen: 500, saleYen: 1225, memo: '独自メモ' });
});

test('注文ごとの自由入力ボディ・プリント単価・材料を見積に反映する', () => {
  const result = calculateEstimate({
    ...input(), bodyId: 'custom',
    body: { id: 'custom', name: '自由入力', costYen: 200, saleYen: 600, memo: '個別注文' },
    printUnitYen: 450,
    materials: [{ id: 'custom-ink', name: '特別インク', unitYen: 20, formula: '単価 * 枚数', memo: '指定色' }],
  }, defaultEstimateSettings());
  assert.equal(result.sales.body, 1200);
  assert.equal(result.sales.print, 900);
  assert.equal(result.costs.body, 400);
  assert.equal(result.costs.materials[0].yen, 40);
  assert.equal(result.costs.total, 440);
  assert.equal(result.sales.printUnitYen, 450);
});

test('異なるボディの枚数を合算し、ボディ売上と仕入れを種類別に計算する', () => {
  const s = settings();
  s.bodies.push({ id: 'b2', name: '5900-01', costYen: 312, saleYen: 770, memo: '' });
  const result = calculateEstimate({ ...input(5), bodyLines: [
    { id: 'line-1', bodyId: 'b1', quantity: 2 },
    { id: 'line-2', bodyId: 'b2', quantity: 3 },
  ] }, s);
  assert.equal(result.quantity, 5);
  assert.equal(result.sales.body, 880 * 2 + 770 * 3);
  assert.equal(result.sales.plate, 6000);
  assert.equal(result.sales.print, 500 * 5);
  assert.equal(result.costs.body, 441 * 2 + 312 * 3);
  assert.deepEqual(result.bodyLines.map(({ quantity }) => quantity), [2, 3]);
  assert.throws(() => calculateEstimate({ ...input(5), bodyLines: [{ bodyId: 'b1', quantity: 2 }] }, s), /枚数/);
  assert.throws(() => calculateEstimate({ ...input(5), bodyLines: [{ bodyId: 'b1', quantity: 0 }, { bodyId: 'b2', quantity: 5 }] }, s), /枚数/);
});

test('複数ボディの刷り直し枚数は注文全体で切り上げて配分する', () => {
  const s = settings(); s.mistakeRate = 0.2;
  s.bodies.push({ id: 'b2', name: '5900-01', costYen: 312, saleYen: 770, memo: '' });
  const result = calculateEstimate({ ...input(5), bodyLines: [
    { bodyId: 'b1', quantity: 2 }, { bodyId: 'b2', quantity: 3 },
  ] }, s);
  assert.equal(result.reprints, 1);
  assert.deepEqual(result.bodyLines.map((line) => line.reprints), [0, 1]);
  assert.equal(result.costs.body, 441 * 2 + 312 * 4);
});

test('シートの2枚の例と同じ売上・原価・粗利・時給を算出する', () => {
  const result = calculateEstimate(input(), settings());
  assert.equal(result.sales.body, 1760);
  assert.equal(result.sales.plate, 6000);
  assert.equal(result.sales.print, 1000);
  assert.equal(result.sales.total, 8760);
  assert.equal(result.costs.total, 5198);
  assert.equal(result.grossProfit, 3562);
  assert.ok(Math.abs(result.work.personHours - (15 + 10 + 5 + 14) * 4 / 60) < 1e-9);
  assert.equal(Math.floor(result.hourlyProfit), 1214);
  assert.equal(result.target.met, true);
  assert.equal(result.target.shortfallPerItemYen, 0);
});

test('段階料金は開始枚数以下で最大の段階を選ぶ', () => {
  const s = settings();
  s.printTiers = [{ from: 1, yen: 700 }, { from: 10, yen: 600 }, { from: 30, yen: 400 }, { from: 50, yen: 300 }];
  assert.equal(calculateEstimate(input(9), s).sales.printUnitYen, 700);
  assert.equal(calculateEstimate(input(12), s).sales.printUnitYen, 600);
  assert.equal(calculateEstimate(input(30), s).sales.printUnitYen, 400);
  s.printTiers.reverse();
  assert.equal(calculateEstimate(input(12), s).sales.printUnitYen, 600);
  assert.equal(calculateEstimate({ ...input(12), printTierFrom: 30 }, s).sales.printUnitYen, 400);
  assert.throws(() => calculateEstimate({ ...input(12), printTierFrom: 99 }, s), /料金段階/);
  s.printTiers[1].from = 1;
  assert.throws(() => calculateEstimate(input(12), s), /開始枚数/);
});

test('ミス率は切り上げ、ボディとインクだけ刷り直し分に加算する', () => {
  const s = settings(); s.mistakeRate = 0.1;
  const result = calculateEstimate(input(12), s);
  assert.equal(result.reprints, 2);
  assert.equal(result.costs.body, 441 * 14);
  assert.equal(result.costs.ink, 30 * 14);
  assert.equal(result.costs.opp, 10 * 12);
  assert.equal(result.mistakeLossYen, 2 * (441 + 30));
});

test('材料式を任意に入力できるが、コード実行や未定義変数は許さない', () => {
  assert.equal(evaluateMaterialFormula('単価 * (枚数 + 刷り直し枚数) * 色数 * 箇所数', { 単価: 30, 枚数: 12, 刷り直し枚数: 2, 色数: 2, 箇所数: 1, 版数: 2 }), 840);
  assert.equal(evaluateMaterialFormula('単価 * 版数', { 単価: 100, 枚数: 12, 刷り直し枚数: 0, 色数: 1, 箇所数: 1, 版数: 2 }), 200);
  assert.throws(() => evaluateMaterialFormula('fetch("/api/state")', { 単価: 1 }), /数式/);
  assert.throws(() => evaluateMaterialFormula('単価 / 0', { 単価: 1 }), /0で割/);
  assert.throws(() => evaluateMaterialFormula('未定義 * 2', { 単価: 1 }), /未定義/);
});

test('独自材料式は原価に一度だけ加算し、設定変更で新しい結果になる', () => {
  const s = settings();
  s.materials.push({ id: 'extra', name: '追加紙', unitYen: 15, formula: '単価 * 枚数', memo: '' });
  assert.equal(calculateEstimate(input(), s).costs.total, 5228);
  s.materials.at(-1).unitYen = 20;
  assert.equal(calculateEstimate(input(), s).costs.total, 5238);
});

test('削除した定型セットの入力は新しい見積原価へ加算しない', () => {
  const result = calculateEstimate({ ...input(), extraLines: [{ name: '特別資材', amountYen: 50, memo: '予備' }] }, settings());
  assert.equal(result.costs.total, 5198);
  assert.equal('extraLines' in result.costs, false);
});

test('送料などのその他原価を明細と合計に一度だけ加算する', () => {
  const result = calculateEstimate({ ...input(), otherCosts: [
    { id: 'shipping', name: '送料', amountYen: 800 },
    { id: 'fee', name: '手数料', amountYen: 120 },
  ] }, settings());
  assert.deepEqual(result.costs.otherCosts.map(({ name, amountYen }) => ({ name, amountYen })), [
    { name: '送料', amountYen: 800 }, { name: '手数料', amountYen: 120 },
  ]);
  assert.equal(result.costs.total, 5198 + 920);
  assert.equal(result.grossProfit, 3562 - 920);
  assert.throws(() => calculateEstimate({ ...input(), otherCosts: [{ name: '', amountYen: 100 }] }, settings()), /項目名/);
  assert.throws(() => calculateEstimate({ ...input(), otherCosts: [{ name: '送料', amountYen: -1 }] }, settings()), /金額/);
  assert.throws(() => calculateEstimate({ ...input(), otherCosts: [{ name: '送料', amountYen: 1.5 }] }, settings()), /金額/);
});

test('製版のみの注文でもその他原価を計上する', () => {
  const result = calculateEstimate({ kind: 'plate-only', plates: 1, otherCosts: [{ name: '送料', amountYen: 800 }] }, defaultEstimateSettings());
  assert.equal(result.costs.total, 4236 + 800);
  assert.equal(result.grossProfit, 6000 - 5036);
});

test('職員補助人時はスタッフ人時に足す', () => {
  const actual = calculateActualHourly({ grossProfitYen: 3562, work: [{ minutes: 60, staffCount: 3 }], assistance: [{ minutes: 30, people: 1 }], targetHourlyYen: 1000 });
  assert.equal(actual.staffHours, 3);
  assert.equal(actual.assistanceHours, 0.5);
  assert.equal(actual.personHours, 3.5);
  assert.equal(actual.hourlyYen, 3562 / 3.5);
  assert.equal(actual.met, true);
  assert.equal(calculateActualHourly({ grossProfitYen: 1, work: [], assistance: [], targetHourlyYen: 1000 }).hourlyYen, null);
});

test('製版を含む全工程の分数に作業人数を掛けて見積人時を求める', () => {
  const result = calculateEstimate({ ...input(), adjustmentMinutes: 12, printMinutes: 8, pressMinutes: 20 }, settings());
  assert.equal(result.work.adjustmentMinutes, 12);
  assert.equal(result.work.printMinutes, 8);
  assert.equal(result.work.pressMinutes, 20);
  assert.equal(result.work.productionHours, (15 + 12 + 8 + 20) / 60);
  assert.equal(result.work.personHours, (15 + 12 + 8 + 20) * 4 / 60);
});

test('旧式の人時で保存された見積も現在の式で表示し、保存済みの金額は維持する', () => {
  const calculated = calculateEstimate(input(), settings());
  const saved = { ...calculated, costs: { ...calculated.costs, extraLines: [{ name: '旧原価', amountYen: 50 }] }, work: { ...calculated.work, personHours: 2.18 }, hourlyProfit: 1631 };
  const refreshed = recalculateEstimateWork(saved, input(), settings());
  assert.equal(refreshed.work.personHours, (15 + 10 + 5 + 14) * 4 / 60);
  assert.equal(refreshed.hourlyProfit, refreshed.grossProfit / refreshed.work.personHours);
  assert.deepEqual(refreshed.costs.extraLines, saved.costs.extraLines);
  assert.equal(refreshed.target.requiredProfitYen, 1000 * refreshed.work.personHours);
});

test('オーダー詳細の作業スタッフ人数を見積人時に使い、不正な人数を拒否する', () => {
  const result = calculateEstimate({ ...input(), workers: 2, adjustmentMinutes: 12, printMinutes: 8, pressMinutes: 20 }, settings());
  assert.equal(result.work.personHours, (15 + 12 + 8 + 20) * 2 / 60);
  assert.throws(() => calculateEstimate({ ...input(), workers: 0 }, settings()), /作業スタッフ人数/);
  assert.throws(() => calculateEstimate({ ...input(), workers: 1.5 }, settings()), /作業スタッフ人数/);
  assert.equal(calculateEstimate({ ...input(), workers: 6 }, settings()).work.workers, 6);
  assert.throws(() => calculateEstimate({ ...input(), workers: 7 }, settings()), /6人以下/);
});

test('印刷込みでは枚数0や負数は見積を確定できない', () => {
  assert.throws(() => calculateEstimate(input(0), settings()), /枚数/);
  assert.throws(() => calculateEstimate({ ...input(), colors: -1 }, settings()), /色数/);
});

test('リピート印刷は版数0で製版売上と版材原価を0円にする', () => {
  const result = calculateEstimate({ ...input(), plates: 0, plateMinutes: 0 }, settings());
  assert.equal(result.plates, 0);
  assert.equal(result.sales.plate, 0);
  assert.equal(result.costs.plate, 0);
  assert.equal(result.costs.film, 0);
  assert.equal(result.costs.filmPrint, 0);
  assert.equal(result.sales.print, 1000);
  assert.equal(result.work.plateMinutes, 0);
  assert.throws(() => calculateEstimate({ ...input(), plates: -1 }, settings()), /版数/);
});

test('製版のみはボディ・印刷入力なしで版材原価と製版売上を計算する', () => {
  const result = calculateEstimate({ kind: 'plate-only', quantity: 0, colors: 0, locations: 0, plates: 2, plateMinutes: 30 }, defaultEstimateSettings());
  assert.equal(result.sales.body, 0);
  assert.equal(result.sales.print, 0);
  assert.equal(result.sales.plate, 12000);
  assert.equal(result.costs.total, 8472);
  assert.equal(result.grossProfit, 3528);
  assert.equal(result.grossProfitPerItem, 1764);
  assert.equal(result.work.productionHours, 0.5);
  assert.equal(result.target.currentUnitYen, 6000);
  assert.ok(Number.isFinite(result.target.requiredUnitYen));
  assert.throws(() => calculateEstimate({ kind: 'plate-only', plates: 0 }, defaultEstimateSettings()), /版数/);
});

test('DTF見積は製版代0で仕入れ単価を原価・販売単価を売上へ別々に計上し、プリント代を維持する', () => {
  const s = settings();
  const oppOnly = s.materials.filter((m) => m.id === 'opp');
  const result = calculateEstimate({
    ...input(4),
    printMethod: 'DTF',
    plates: 9,
    materials: oppOnly,
    dtfSheets: [
      { id: 'd1', name: 'A3シート', costYen: 1320, saleYen: 2000, quantity: 2 },
      { id: 'd2', name: 'A4シート', costYen: 700, saleYen: 1100, quantity: 1 },
    ],
  }, s);
  assert.equal(result.plates, 0);
  assert.equal(result.sales.plate, 0);
  assert.equal(result.sales.dtfSheet, 5100);
  assert.equal(result.sales.dtfSheets.length, 2);
  assert.equal(result.sales.print, 2000);
  assert.equal(result.sales.total, result.sales.body + 5100 + 2000);
  assert.equal(result.costs.dtfSheet, 3340);
  assert.equal(result.costs.materials.length, 1);
  assert.equal(result.costs.materials[0].yen, 40);
  assert.equal(result.costs.total, result.costs.body + 3340 + 40);

  // 旧形式（unitYenのみ）の後方互換
  const legacy = calculateEstimate({
    ...input(4),
    printMethod: 'DTF',
    materials: oppOnly,
    dtfSheets: [{ id: 'd-old', name: '旧A3', unitYen: 1320, quantity: 2 }],
  }, s);
  assert.equal(legacy.sales.dtfSheet, 2640);
  assert.equal(legacy.costs.dtfSheet, 2640);
});

test('既存DTFオーダー（dtfSheets未設定）もエラーにならず0円フォールバックする', () => {
  const result = calculateEstimate({
    ...input(4),
    printMethod: 'DTF',
    plates: 0,
  }, settings());
  assert.equal(result.sales.plate, 0);
  assert.equal(result.sales.dtfSheet, 0);
  assert.deepEqual(result.sales.dtfSheets, []);
  assert.equal(result.costs.dtfSheet, 0);
});
