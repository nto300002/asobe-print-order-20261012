import { calculateEstimate, isDtfPrintMethod } from './estimate.mjs';

export const CONSUMPTION_TAX_RATE = 0.1;

export function quotationAmounts(sales) {
  const subtotal = Math.round(Number(sales.total));
  if (!Number.isFinite(subtotal) || subtotal < 0) throw new Error('お見積もり金額が正しくありません');
  const tax = Math.floor(subtotal * CONSUMPTION_TAX_RATE);
  return { subtotal, tax, total: subtotal + tax };
}

export function quotationPerPiece(quote) {
  if (!quote || quote.input?.kind === 'plate-only') return null;
  const quantity = Number(quote.result?.quantity);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return null;
  return Math.round(quote.amounts.total / quantity);
}

export function quotationForOrder(order, currentSettings) {
  const saved = order.estimate;
  const input = order.orderInput || saved?.input;
  if (!input) return null;
  const isDtf = input.kind !== 'plate-only' && (isDtfPrintMethod(order) || isDtfPrintMethod(input));
  const savedNeedsDtfRecalc = Boolean(isDtf && saved && (!saved.input?.printMethod || (saved.result?.sales?.plate ?? 0) > 0));
  const useSaved = Boolean(saved && !savedNeedsDtfRecalc && (!order.orderInput || JSON.stringify(order.orderInput) === JSON.stringify(saved.input)));
  const settings = useSaved ? saved.settings : currentSettings || saved?.settings;
  if (!settings) return null;
  try {
    const calcInput = !input.printMethod && order.printMethod ? { ...input, printMethod: order.printMethod } : input;
    const result = useSaved ? saved.result : calculateEstimate(calcInput, settings);
    return { order, input, result, amounts: quotationAmounts(result.sales) };
  } catch {
    return null;
  }
}
