const DEFAULT_MATERIALS = [
  { id: 'ink', name: 'インク代', unitYen: 30, formula: '単価 * (枚数 + 刷り直し枚数) * 色数 * 箇所数', memo: '' },
  { id: 'opp', name: 'OPP袋', unitYen: 10, formula: '単価 * 枚数', memo: '' },
  { id: 'plate', name: '版の原価', unitYen: 4000, formula: '単価 * 版数', memo: '' },
  { id: 'film', name: 'OHPフィルム代', unitYen: 136, formula: '単価 * 版数', memo: '' },
  { id: 'filmPrint', name: 'OHPフィルムプリント代', unitYen: 100, formula: '単価 * 版数', memo: '' },
];

const DEFAULT_BODY_MEMO = '参考上代×0.7';

const DEFAULT_BODIES = [
  { id: 'customer-supplied', name: '持ち込み（ボディなし）', costYen: 0, saleYen: 0, memo: '' },
];

const REMOVED_LEGACY_BODY_IDS = new Set(['heavyweight']);

const LEGACY_DUPLICATE_BODY_ALIASES = new Map([
  ['5001-white-s-xl', 'sheet-row-20'],
  ['5001-color-s-xl', 'sheet-row-21'],
  ['5001-white-xxl-plus', 'sheet-row-22'],
  ['5001-color-xxl-plus', 'sheet-row-23'],
  ['dry-tshirt', 'sheet-row-18'],
  ['hoodie-sweatshirt', 'sheet-row-56'],
]);

// 出典: https://docs.google.com/spreadsheets/d/1zN7AVMsRvREsbfdx2nWIOTIf3TrnMaa2Jt3_t4ZIlck/edit?gid=1918396380
// 「定番ボディ一覧」A18:L69 の B列・E列・F列・K列（使う仕入れ値）・L列（売値）。行番号をIDに使い、重複追加を防ぐ。
const BODY_CATALOG_ROWS = [
  [18, '5900-01', 'ホワイト・カラー', 'S〜XL', 312, 623],
  [19, '5900-01', 'ホワイト・カラー', 'XXL〜4XL', 350, 700],
  [20, '5001-01', 'ホワイト', 'S〜XL', 441, 882],
  [21, '5001-01', 'カラー', 'S〜XL', 476, 952],
  [22, '5001-01', 'ホワイト', 'XXL', 553, 1106],
  [23, '5001-01', 'カラー', 'XXL', 627, 1253],
  [24, '5001-01', 'ホワイト', 'XXXL', 637, 1274],
  [25, '5001-01', 'カラー', 'XXXL', 707, 1414],
  [26, '5001-02', 'ホワイト', '90〜160cm', 403, 805],
  [27, '5001-02', 'カラー', '90〜160cm', 434, 868],
  [28, '5942-01', 'ホワイト', 'XS〜XL', 616, 1232],
  [29, '5942-01', 'カラー', 'XS〜XL', 655, 1309],
  [30, '5942-01', 'ホワイト', 'XXL', 784, 1568],
  [31, '5942-01', 'カラー', 'XXL', 861, 1722],
  [32, '5942-01', 'ホワイト', 'XXXL', 861, 1722],
  [33, '5942-01', 'カラー', 'XXXL', 963, 1925],
  [35, '5011-01', 'ホワイト', 'XS〜XL', 693, 1386],
  [36, '5011-01', 'カラー', 'XS〜XL', 770, 1540],
  [37, '5011-01', 'ホワイト', 'XXL', 812, 1624],
  [38, '5011-01', 'カラー', 'XXL', 910, 1820],
  [40, '5044-01', 'ホワイト・カラー', 'S〜XL', 1327, 2653],
  [41, '5044-01', 'ホワイト・カラー', 'XXL', 1589, 3178],
  [42, '5044-01', 'ホワイト・カラー', 'XXXL', 1698, 3395],
  [43, '5044-01', 'アッシュ', 'S〜XL', 1855, 3710],
  [44, '5044-01', 'アッシュ', 'XXL', 2044, 4088],
  [45, '5928-01', 'ホワイト・カラー', 'S〜XL', 1327, 2653],
  [46, '5928-01', 'ホワイト・カラー', 'XXL', 1589, 3178],
  [47, '5928-01', 'ホワイト・カラー', 'XXXL', 1698, 3395],
  [48, '5928-01', 'アッシュ', 'S〜XL', 1460, 2919],
  [49, '5928-01', 'アッシュ', 'XXL', 1719, 3437],
  [51, '5214-01', 'ホワイト・カラー', 'S〜XL', 1782, 3563],
  [52, '5214-01', 'ホワイト・カラー', 'XXL', 2153, 4305],
  [53, '5214-01', 'ホワイト・カラー', 'XXXL', 2286, 4571],
  [54, '5214-01', 'アッシュ', 'S〜XL', 2426, 4851],
  [55, '5214-01', 'アッシュ', 'XXL', 2685, 5369],
  [56, '5618-01', 'ホワイト・カラー', 'S〜XL', 1782, 3563],
  [57, '5618-01', 'ホワイト・カラー', 'XXL', 2153, 4305],
  [58, '5618-01', 'ホワイト・カラー', 'XXXL', 2286, 4571],
  [59, '5618-01', 'アッシュ', 'S〜XL', 1911, 3822],
  [60, '5618-01', 'アッシュ', 'XXL', 2310, 4620],
  [62, '5213-01', '全色', 'S〜XL', 1981, 3962],
  [63, '5213-01', '全色', 'XXL', 2370, 4739],
  [64, '5213-01', '全色', 'XXXL', 2552, 5103],
  [65, '5620-01', 'ホワイト・カラー', 'S〜XL', 1981, 3962],
  [66, '5620-01', 'ホワイト・カラー', 'XXL', 2370, 4739],
  [67, '5620-01', 'ホワイト・カラー', 'XXXL', 2552, 5103],
  [68, '5620-01', 'アッシュ', 'S〜XL', 2153, 4305],
  [69, '5620-01', 'アッシュ', 'XXL', 2569, 5138],
];

function legacyCalculatedBodySaleYen(costYen) {
  const cost = Number(costYen);
  if (!Number.isSafeInteger(cost) || cost < 0) return null;
  const increased = (BigInt(cost) * 35n) / 10n;
  return Number((increased * 7n) / 10n);
}

export function catalogBodies() {
  return BODY_CATALOG_ROWS.map(([row, model, color, size, costYen, saleYen]) => ({
    id: `sheet-row-${row}`,
    name: `${model} / ${color} / ${size}`,
    costYen,
    saleYen,
    memo: DEFAULT_BODY_MEMO,
  }));
}

export function includeCatalogBodies(settings) {
  if (!settings || settings.bodyCatalogVersion >= 4) return settings;
  const catalog = catalogBodies();
  const catalogById = new Map(catalog.map((body) => [body.id, body]));
  const version = Number(settings.bodyCatalogVersion) || 0;
  let bodies = Array.isArray(settings.bodies) ? settings.bodies : [];
  if (version < 1) {
    const existing = new Set(bodies.map((body) => body.id));
    bodies = [...bodies, ...catalog.filter((body) => !existing.has(body.id))];
  }
  bodies = bodies
    .filter((body) => !LEGACY_DUPLICATE_BODY_ALIASES.has(body.id) && !REMOVED_LEGACY_BODY_IDS.has(body.id))
    .map((body) => {
      const sheetBody = catalogById.get(body.id);
      if (sheetBody) {
        if (Number(body.costYen) !== sheetBody.costYen) return body;
        const legacySale = legacyCalculatedBodySaleYen(sheetBody.costYen);
        const nextSale = Number(body.saleYen) === legacySale ? sheetBody.saleYen : body.saleYen;
        const currentMemo = body.memo ?? '';
        const nextMemo = currentMemo === '' || currentMemo === '参考上代×35%' ? sheetBody.memo : body.memo;
        return nextSale === body.saleYen && nextMemo === body.memo ? body : { ...body, saleYen: nextSale, memo: nextMemo };
      }
      return body;
    });
  return {
    ...settings,
    bodyCatalogVersion: 4,
    bodies,
  };
}

export function calculatedBodySaleYen(costYen) {
  if (costYen == null || String(costYen).trim() === '') throw new Error('仕入れ単価を入力してください');
  const cost = Number(costYen);
  if (!Number.isSafeInteger(cost) || cost < 0) throw new Error('仕入れ単価は0以上の整数で入力してください');
  const sale = BigInt(cost) * 2n;
  if (sale > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('仕入れ単価が大きすぎます');
  return Number(sale);
}

export function defaultEstimateSettings() {
  return {
    targetHourlyYen: 1000, workers: 4, mistakeRate: 0,
    basicFieldOrder: ['targetHourlyYen', 'workers', 'mistakeRate', 'plateSaleYen', 'printMinutesPerUnit', 'pressMinutesPerItem', 'adjustmentMinutes', 'adjustmentEvery'],
    plateSaleYen: 6000,
    printTiers: [{ from: 1, yen: 500 }, { from: 10, yen: 500 }, { from: 30, yen: 500 }, { from: 50, yen: 500 }],
    bodyCatalogVersion: 4,
    bodies: [...catalogBodies(), ...structuredClone(DEFAULT_BODIES)], materials: structuredClone(DEFAULT_MATERIALS),
    printMinutesPerUnit: 2.5, pressMinutesPerItem: 7,
    adjustmentMinutes: 10, adjustmentEvery: 5,
  };
}

const VARIABLES = new Set(['単価', '枚数', '刷り直し枚数', '色数', '箇所数', '版数']);
export function evaluateMaterialFormula(formula, values) {
  if (typeof formula !== 'string' || formula.length > 300 || !formula.trim()) throw new Error('数式を入力してください');
  const tokens = (formula.match(/\s*([\p{L}_][\p{L}\p{N}_]*|(?:\d+(?:\.\d+)?)|[()+\-*/])\s*/gu) || []).map((token) => token.trim());
  if (tokens.join('').replace(/\s/g, '') !== formula.replace(/\s/g, '')) throw new Error('数式に使用できない文字があります');
  let at = 0;
  const peek = () => tokens[at];
  const atom = () => {
    if (peek() === '(') { at++; const value = expression(); if (tokens[at++] !== ')') throw new Error('数式の括弧が正しくありません'); return value; }
    if (peek() === '-') { at++; return -atom(); }
    const token = tokens[at++];
    if (token == null) throw new Error('数式が途中で終わっています');
    if (/^\d/.test(token)) return Number(token);
    if (!VARIABLES.has(token)) throw new Error(`未定義の変数: ${token}`);
    const value = Number(values[token]);
    if (!Number.isFinite(value)) throw new Error(`未定義の変数: ${token}`);
    return value;
  };
  const product = () => {
    let value = atom();
    while (peek() === '*' || peek() === '/') {
      const op = tokens[at++], right = atom();
      if (op === '/' && right === 0) throw new Error('0で割ることはできません');
      value = op === '*' ? value * right : value / right;
    }
    return value;
  };
  const expression = () => {
    let value = product();
    while (peek() === '+' || peek() === '-') {
      const op = tokens[at++], right = product();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  };
  const result = expression();
  if (at !== tokens.length || !Number.isFinite(result) || result < 0) throw new Error('数式の結果が正しくありません');
  return result;
}

function integer(value, label, min = 0) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`${label}は${min}以上の整数で入力してください`);
  return n;
}
function amount(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label}は0以上の数値で入力してください`);
  return n;
}

export function isDtfPrintMethod(target) {
  if (!target) return false;
  if (typeof target === 'string') return target.trim().toUpperCase() === 'DTF';
  return isDtfPrintMethod(target.printMethod)
    || isDtfPrintMethod(target.orderInput?.printMethod)
    || isDtfPrintMethod(target.estimate?.input?.printMethod);
}

export function dtfSheetsForInput(input) {
  if (input?.dtfSheets == null) return [];
  if (!Array.isArray(input.dtfSheets)) throw new Error('DTFシートの情報が正しくありません');
  return input.dtfSheets.map((line, index) => {
    const name = String(line?.name || '').trim();
    const label = name || `DTFシート ${index + 1}`;
    const rawCost = line?.costYen !== undefined ? line.costYen : line?.unitYen;
    const rawSale = line?.saleYen !== undefined ? line.saleYen : line?.unitYen;
    if (rawCost === '' || rawCost == null || !Number.isSafeInteger(Number(rawCost)) || Number(rawCost) < 0) {
      throw new Error(`${label}の仕入れ単価は0以上の整数で入力してください`);
    }
    if (rawSale === '' || rawSale == null || !Number.isSafeInteger(Number(rawSale)) || Number(rawSale) < 0) {
      throw new Error(`${label}の販売単価は0以上の整数で入力してください`);
    }
    if (line?.quantity === '' || line?.quantity == null || !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) < 1) {
      throw new Error(`${label}の枚数は1以上の整数で入力してください`);
    }
    const costYen = Number(rawCost);
    const saleYen = Number(rawSale);
    const quantity = Number(line.quantity);
    return {
      id: line.id || `dtf-${index + 1}`,
      name,
      costYen,
      saleYen,
      quantity,
      costAmountYen: costYen * quantity,
      saleAmountYen: saleYen * quantity,
    };
  });
}

export function bodyLinesForInput(input) {
  return Array.isArray(input.bodyLines) && input.bodyLines.length
    ? input.bodyLines
    : [{ id: 'body-1', bodyId: input.bodyId, body: input.body, quantity: input.quantity }];
}

function otherCostsForInput(input) {
  if (input.otherCosts != null && !Array.isArray(input.otherCosts)) throw new Error('その他の原価が正しくありません');
  return (input.otherCosts || []).map((line) => {
    const name = String(line?.name || '').trim();
    if (!name) throw new Error('その他の項目名を入力してください');
    if (line?.amountYen === '' || line?.amountYen == null || !Number.isSafeInteger(Number(line.amountYen)) || Number(line.amountYen) < 0) throw new Error(`${name}の金額は0以上の整数で入力してください`);
    return { ...line, name, amountYen: Number(line.amountYen) };
  });
}

export function otherItemsForInput(input) {
  if (input?.otherItems != null && !Array.isArray(input.otherItems)) throw new Error('その他の注文内容が正しくありません');
  return (input?.otherItems || []).map((line, index) => {
    const label = `その他 ${index + 1}`;
    const name = String(line?.name || '').trim();
    if (!name) throw new Error(`${label}の名前を入力してください`);
    const qty = integer(line?.quantity, `${name}の枚数`, 1);
    const rawCost = line?.costYen === '' || line?.costYen == null ? 0 : Number(line.costYen);
    const rawSale = line?.saleYen === '' || line?.saleYen == null ? 0 : Number(line.saleYen);
    if (!Number.isSafeInteger(rawCost) || rawCost < 0) throw new Error(`${name}の原価は0以上の整数で入力してください`);
    if (!Number.isSafeInteger(rawSale) || rawSale < 0) throw new Error(`${name}の売上は0以上の整数で入力してください`);
    return {
      id: line?.id || `other-${index + 1}`,
      name,
      quantity: qty,
      costYen: rawCost,
      saleYen: rawSale,
      memo: String(line?.memo || ''),
    };
  });
}

export function calculateEstimate(input, settings) {
  const s = { ...defaultEstimateSettings(), ...settings };
  const otherCosts = otherCostsForInput(input);
  const otherTotal = otherCosts.reduce((sum, line) => sum + line.amountYen, 0);
  const otherItems = otherItemsForInput(input);
  const otherItemSaleTotal = otherItems.reduce((sum, row) => sum + row.saleYen, 0);
  const otherItemCostTotal = otherItems.reduce((sum, row) => sum + row.costYen, 0);
  const otherItemSaleRows = otherItems.map(({ id, name, quantity: qty, saleYen, memo }) => ({
    id, name, quantity: qty, saleYen, amountYen: saleYen, memo,
  }));
  const otherItemCostRows = otherItems.map(({ id, name, quantity: qty, costYen, memo }) => ({
    id, name, quantity: qty, costYen, amountYen: costYen, memo,
  }));
  if (input.kind === 'plate-only') {
    const plates = integer(input.plates, '版数', 1);
    const selectedMaterials = Array.isArray(input.materials) ? input.materials : s.materials;
    const variables = { 枚数: 0, 刷り直し枚数: 0, 色数: 0, 箇所数: 0, 版数: plates };
    const materialRows = selectedMaterials.map((material) => {
      if (!String(material.name || '').trim()) throw new Error('材料名を入力してください');
      const unitYen = amount(material.unitYen, `${material.name}の単価`);
      return { ...material, unitYen, yen: Math.round(evaluateMaterialFormula(material.formula, { ...variables, 単価: unitYen })) };
    });
    const salePlate = amount(s.plateSaleYen, '製版代') * plates;
    const saleTotal = salePlate + otherItemSaleTotal;
    const costs = {
      body: 0, dtfSheet: 0, dtfSheets: [], materials: materialRows, otherCosts,
      otherItem: otherItemCostTotal, otherItems: otherItemCostRows,
      total: materialRows.reduce((sum, row) => sum + row.yen, otherTotal + otherItemCostTotal),
    };
    const grossProfit = saleTotal - costs.total;
    return recalculateEstimateWork({
      kind: 'plate-only', quantity: 0, colors: 0, locations: 0, plates, reprints: 0,
      sales: { body: 0, plate: salePlate, dtfSheet: 0, dtfSheets: [], otherItem: otherItemSaleTotal, otherItems: otherItemSaleRows, printTierFrom: null, printUnitYen: 0, print: 0, total: saleTotal },
      costs, grossProfit, grossMargin: saleTotal ? grossProfit / saleTotal : 0,
      grossProfitPerItem: grossProfit / plates, mistakeLossYen: 0,
      work: { plateMinutes: amount(input.plateMinutes ?? 0, '製版時間'), adjustmentMinutes: 0, printMinutes: 0, pressMinutes: 0 },
    }, input, s);
  }
  const dtf = isDtfPrintMethod(input);
  const quantity = integer(input.quantity, '枚数', 1);
  const colors = integer(input.colors, '色数', 1);
  const locations = integer(input.locations, '箇所数', 1);
  const plates = dtf ? 0 : integer(input.plates, '版数', 0);
  const dtfSheets = dtf ? dtfSheetsForInput(input) : [];
  const dtfSheetSaleTotal = dtfSheets.reduce((sum, row) => sum + row.saleAmountYen, 0);
  const dtfSheetCostTotal = dtfSheets.reduce((sum, row) => sum + row.costAmountYen, 0);
  const dtfSheetSaleRows = dtfSheets.map(({ id, name, saleYen, quantity: qty, saleAmountYen }) => ({
    id, name, unitYen: saleYen, saleYen, quantity: qty, amountYen: saleAmountYen,
  }));
  const dtfSheetCostRows = dtfSheets.map(({ id, name, costYen, quantity: qty, costAmountYen }) => ({
    id, name, unitYen: costYen, costYen, quantity: qty, amountYen: costAmountYen,
  }));
  if (Array.isArray(input.bodyLines) && input.bodyLines.length === 0) throw new Error('ボディを1件以上入力してください');
  const bodyLines = bodyLinesForInput(input).map((line) => {
    const lineQuantity = integer(line.quantity, '各ボディの枚数', 1);
    const aliasId = LEGACY_DUPLICATE_BODY_ALIASES.get(line.bodyId);
    const body = line.body && line.body.id === line.bodyId
      ? line.body
      : s.bodies.find((item) => item.id === line.bodyId) || (aliasId ? s.bodies.find((item) => item.id === aliasId) : null);
    if (!body) throw new Error('ボディを選択してください');
    if (!String(body.name || '').trim()) throw new Error('ボディ名を入力してください');
    return { ...line, quantity: lineQuantity, body };
  });
  if (bodyLines.reduce((sum, line) => sum + line.quantity, 0) !== quantity) throw new Error('注文枚数と各ボディの枚数を揃えてください');
  const tiers = s.printTiers.map((tier) => ({ from: integer(tier.from, '開始枚数', 1), yen: amount(tier.yen, 'プリント単価') })).sort((a, b) => a.from - b.from);
  if (!tiers.length || tiers[0].from !== 1 || tiers.some((tier, i) => i && tier.from === tiers[i - 1].from)) throw new Error('プリント単価の開始枚数は1を含め、重複なく設定してください');
  const chosenTier = input.printTierFrom == null || input.printTierFrom === ''
    ? [...tiers].reverse().find((tier) => tier.from <= quantity)
    : tiers.find((tier) => tier.from === integer(input.printTierFrom, '料金段階', 1));
  if (!chosenTier) throw new Error('料金段階を選択してください');
  const printUnitYen = input.printUnitYen == null || input.printUnitYen === '' ? chosenTier.yen : amount(input.printUnitYen, 'プリント単価');
  const reprints = Math.ceil(quantity * amount(s.mistakeRate, 'ミス率'));
  const saleBody = bodyLines.reduce((sum, line) => sum + amount(line.body.saleYen, 'ボディ販売単価') * line.quantity, 0);
  const salePlate = dtf ? 0 : amount(s.plateSaleYen, '製版代') * plates;
  const salePrint = printUnitYen * quantity * colors * locations;
  const sales = {
    body: saleBody, plate: salePlate, dtfSheet: dtfSheetSaleTotal, dtfSheets: dtfSheetSaleRows,
    otherItem: otherItemSaleTotal, otherItems: otherItemSaleRows,
    printTierFrom: chosenTier.from, printUnitYen, print: salePrint,
    total: saleBody + salePlate + dtfSheetSaleTotal + salePrint + otherItemSaleTotal,
  };
  const variables = { 枚数: quantity, 刷り直し枚数: reprints, 色数: colors, 箇所数: locations, 版数: plates };
  const selectedMaterials = Array.isArray(input.materials) ? input.materials : s.materials;
  const materialRows = selectedMaterials.map((material) => {
    if (!String(material.name || '').trim()) throw new Error('材料名を入力してください');
    const unitYen = amount(material.unitYen, `${material.name}の単価`);
    const yen = Math.round(evaluateMaterialFormula(material.formula, { ...variables, 単価: unitYen }));
    return { ...material, unitYen, yen };
  });
  // 刷り直し枚数は注文全体で切り上げ、各ボディの枚数比で配分する。
  const shares = bodyLines.map((line, index) => ({ index, exact: reprints * line.quantity / quantity }));
  let remainder = reprints - shares.reduce((sum, share) => sum + Math.floor(share.exact), 0);
  const allocated = shares.map((share) => Math.floor(share.exact));
  for (const share of [...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.index - b.index)) {
    if (remainder-- <= 0) break;
    allocated[share.index]++;
  }
  const costedBodyLines = bodyLines.map((line, index) => ({ ...line, reprints: allocated[index] }));
  const bodyCost = costedBodyLines.reduce((sum, line) => sum + amount(line.body.costYen, 'ボディ仕入れ単価') * (line.quantity + line.reprints), 0);
  const costs = { body: bodyCost, ...Object.fromEntries(materialRows.map((row) => [row.id, row.yen])) };
  costs.dtfSheet = dtfSheetCostTotal;
  costs.dtfSheets = dtfSheetCostRows;
  costs.materials = materialRows;
  costs.otherCosts = otherCosts;
  costs.otherItem = otherItemCostTotal;
  costs.otherItems = otherItemCostRows;
  costs.total = bodyCost + dtfSheetCostTotal + otherItemCostTotal + materialRows.reduce((sum, row) => sum + row.yen, otherTotal);
  const grossProfit = sales.total - costs.total;
  const plateMinutes = amount(input.plateMinutes ?? 0, '製版時間');
  const adjustmentMinutes = input.adjustmentMinutes == null || input.adjustmentMinutes === '' ? Math.ceil(quantity / integer(s.adjustmentEvery, '調整間隔', 1)) * locations * amount(s.adjustmentMinutes, '調整時間') : amount(input.adjustmentMinutes, 'サイズ調整時間');
  const printMinutes = input.printMinutes == null || input.printMinutes === '' ? (quantity + reprints) * colors * locations * amount(s.printMinutesPerUnit, 'プリント時間') : amount(input.printMinutes, 'プリント時間');
  const pressMinutes = input.pressMinutes == null || input.pressMinutes === '' ? (quantity + reprints) * amount(s.pressMinutesPerItem, 'プレス時間') : amount(input.pressMinutes, 'プレス時間');
  const inkUnit = selectedMaterials.find((material) => material.id === 'ink')?.unitYen || 0;
  const mistakeLossYen = costedBodyLines.reduce((sum, line) => sum + line.reprints * (Number(line.body.costYen) + inkUnit * colors * locations), 0);
  return recalculateEstimateWork({ quantity, colors, locations, plates, body: costedBodyLines[0].body, bodyLines: costedBodyLines, reprints, sales, costs, grossProfit, grossMargin: sales.total ? grossProfit / sales.total : 0, grossProfitPerItem: grossProfit / quantity, mistakeLossYen, work: { plateMinutes, adjustmentMinutes, printMinutes, pressMinutes } }, input, s);
}

export function recalculateEstimateWork(result, input, settings) {
  const { plateMinutes, adjustmentMinutes, printMinutes, pressMinutes } = result.work;
  const workers = integer(input.workers ?? settings.workers, '作業スタッフ人数', 1);
  if (workers > 6) throw new Error('作業スタッフ人数は6人以下で入力してください');
  const productionHours = (plateMinutes + adjustmentMinutes + printMinutes + pressMinutes) / 60;
  const personHours = productionHours * workers;
  const hourlyProfit = personHours > 0 ? result.grossProfit / personHours : null;
  const targetHourlyYen = amount(settings.targetHourlyYen, '目標時給');
  const requiredProfitYen = targetHourlyYen * personHours;
  const requiredSalesYen = result.costs.total + requiredProfitYen;
  const units = result.kind === 'plate-only' ? result.plates : result.quantity;
  const target = { ...result.target, hourlyYen: targetHourlyYen, met: hourlyProfit == null ? null : hourlyProfit >= targetHourlyYen, requiredProfitYen, requiredSalesYen, requiredUnitYen: requiredSalesYen / units, currentUnitYen: result.sales.total / units, shortfallPerItemYen: Math.max(0, (requiredSalesYen - result.sales.total) / units) };
  return { ...result, work: { ...result.work, productionHours, personHours, workers }, hourlyProfit, target };
}

export function calculateActualHourly({ grossProfitYen, work, assistance, targetHourlyYen }) {
  const staffHours = work.reduce((sum, row) => sum + amount(row.minutes, '作業時間') * integer(row.staffCount, '作業スタッフ人数') / 60, 0);
  const assistanceHours = assistance.reduce((sum, row) => sum + amount(row.minutes, '職員補助時間') * integer(row.people, '職員人数', 1) / 60, 0);
  const personHours = staffHours + assistanceHours;
  const hourlyYen = personHours ? Number(grossProfitYen) / personHours : null;
  return { staffHours, assistanceHours, personHours, hourlyYen, met: hourlyYen == null ? null : hourlyYen >= targetHourlyYen };
}
