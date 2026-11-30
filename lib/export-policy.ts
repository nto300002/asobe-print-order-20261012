// Version 4: approved keys in the serialized app_state business document.
// A new key must be reviewed and added here before it can leave the application.
export const jsonPolicyVersion = 4;

const shared = {
  body: 'costYen id memo name saleYen',
  settings: 'adjustmentEvery adjustmentMinutes basicFieldOrder bodies bodyCatalogVersion materials mistakeRate plateSaleYen pressMinutesPerItem printMinutesPerUnit printTiers targetHourlyYen workers',
  input: 'adjustmentMinutes body bodyId bodyLines colors dtfSheets kind locations materials otherCosts plateMinutes plates pressMinutes printMethod printMinutes printTierFrom printUnitYen quantity workers',
  material: 'formula id memo name unitYen',
  dtfSheetInput: 'costYen id name quantity saleYen unitYen',
  dtfSheetResult: 'amountYen costYen id name quantity saleYen unitYen',
} as const;

const policy: Record<string, string> = {
  '$': 'orders sessions costSets estimateSettings',
  '$.estimateSettings': shared.settings,
  '$.estimateSettings.bodies[]': shared.body,
  '$.estimateSettings.materials[]': shared.material,
  '$.estimateSettings.printTiers[]': 'from yen',
  '$.orders[]': 'content costLines createdAt customerName deletedAt dueDate estimate handoffDate id items orderInput phaseTimers printMethod progressAdjustment updatedAt',
  '$.orders[].phaseTimers': 'adjustment press print',
  '$.orders[].phaseTimers.adjustment': 'elapsedMs startedAt',
  '$.orders[].phaseTimers.press': 'elapsedMs startedAt',
  '$.orders[].phaseTimers.print': 'elapsedMs startedAt',
  '$.orders[].estimate': 'input result settings updatedAt',
  '$.orders[].estimate.input': shared.input,
  '$.orders[].estimate.input.body': shared.body,
  '$.orders[].estimate.input.bodyLines[]': 'body bodyId id quantity',
  '$.orders[].estimate.input.bodyLines[].body': shared.body,
  '$.orders[].estimate.input.dtfSheets[]': shared.dtfSheetInput,
  '$.orders[].estimate.input.materials[]': shared.material,
  '$.orders[].estimate.input.otherCosts[]': 'amountYen id name',
  '$.orders[].estimate.result': 'body bodyLines colors costs grossMargin grossProfit grossProfitPerItem hourlyProfit kind locations mistakeLossYen plates quantity reprints sales target work',
  '$.orders[].estimate.result.body': shared.body,
  '$.orders[].estimate.result.bodyLines[]': 'body bodyId id quantity reprints',
  '$.orders[].estimate.result.bodyLines[].body': shared.body,
  '$.orders[].estimate.result.costs': 'body dtfSheet dtfSheets film filmPrint ink materials opp otherCosts plate total',
  '$.orders[].estimate.result.costs.dtfSheets[]': shared.dtfSheetResult,
  '$.orders[].estimate.result.costs.materials[]': 'formula id memo name unitYen yen',
  '$.orders[].estimate.result.costs.otherCosts[]': 'amountYen id name',
  '$.orders[].estimate.result.sales': 'body dtfSheet dtfSheets plate print printTierFrom printUnitYen total',
  '$.orders[].estimate.result.sales.dtfSheets[]': shared.dtfSheetResult,
  '$.orders[].estimate.result.target': 'currentUnitYen hourlyYen met requiredProfitYen requiredSalesYen requiredUnitYen shortfallPerItemYen',
  '$.orders[].estimate.result.work': 'adjustmentMinutes personHours plateMinutes pressMinutes printMinutes productionHours workers',
  '$.orders[].estimate.settings': shared.settings,
  '$.orders[].estimate.settings.bodies[]': shared.body,
  '$.orders[].estimate.settings.materials[]': shared.material,
  '$.orders[].estimate.settings.printTiers[]': 'from yen',
  '$.orders[].items[]': 'colorCode colorName costUnitYen id inkColor material modelNumber printColorCount quantity saleUnitYen saleYen size',
  '$.orders[].orderInput': shared.input,
  '$.orders[].orderInput.body': shared.body,
  '$.orders[].orderInput.bodyLines[]': 'body bodyId id quantity',
  '$.orders[].orderInput.bodyLines[].body': shared.body,
  '$.orders[].orderInput.dtfSheets[]': shared.dtfSheetInput,
  '$.orders[].orderInput.materials[]': shared.material,
  '$.orders[].orderInput.otherCosts[]': 'amountYen id name',
  '$.sessions[]': 'assistanceSegments completedAt completedQuantity durationOverrideMs finishedAt id memo orderId people phaseMinutes phaseTimers reviewedAt segments staffHelp startedAt status',
  '$.sessions[].phaseMinutes': 'adjustmentMinutes plateMinutes pressMinutes printMinutes',
  '$.sessions[].phaseTimers': 'adjustment press print',
  '$.sessions[].phaseTimers.adjustment': 'elapsedMs startedAt',
  '$.sessions[].phaseTimers.press': 'elapsedMs startedAt',
  '$.sessions[].phaseTimers.print': 'elapsedMs startedAt',
  '$.sessions[].segments[]': 'endedAt startedAt',
};

const allowed = new Map(Object.entries(policy).map(([path, names]) => [path, new Set(names.split(' '))]));

export function assertApprovedState(value: unknown): void {
  function visit(item: unknown, path: string): void {
    if (Array.isArray(item)) {
      for (const child of item) visit(child, path + '[]');
      return;
    }
    if (item === null || typeof item !== 'object') return;
    const keys = allowed.get(path);
    if (!keys) throw new Error(`Unclassified JSON object at ${path}`);
    for (const [key, child] of Object.entries(item)) {
      // Cost components may use a material UUID as a map key.
      if (!keys.has(key) && !(path === '$.orders[].estimate.result.costs' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key))) {
        throw new Error(`Unapproved JSON key at ${path}.${key}`);
      }
      visit(child, path + '.' + key);
    }
  }
  visit(value, '$');
}
