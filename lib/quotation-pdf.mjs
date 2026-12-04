import { isDtfPrintMethod } from './estimate.mjs';

const enc = new TextEncoder();
const bytes = (text) => enc.encode(text);

function pdfWithJpeg(jpeg) {
  const parts = [];
  const offsets = [0];
  let length = 0;
  const append = (part) => { parts.push(part); length += part.length; };
  const start = (id) => { offsets[id] = length; append(bytes(`${id} 0 obj\n`)); };
  const end = () => append(bytes('\nendobj\n'));
  append(bytes('%PDF-1.4\n'));
  start(1); append(bytes('<< /Type /Catalog /Pages 2 0 R >>')); end();
  start(2); append(bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')); end();
  start(3); append(bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>')); end();
  start(4); append(bytes(`<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)); append(jpeg); append(bytes('\nendstream')); end();
  const contents = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
  start(5); append(bytes(`<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`)); end();
  const xref = length;
  append(bytes('xref\n0 6\n0000000000 65535 f \n'));
  for (let id = 1; id <= 5; id++) append(bytes(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`));
  append(bytes(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  const output = new Uint8Array(length);
  let position = 0;
  for (const part of parts) { output.set(part, position); position += part.length; }
  return output;
}

const yen = (value) => `¥${Math.round(Number(value)).toLocaleString('ja-JP')}`;

export async function exportQuotationPdf(quote) {
  const plateOnly = quote.input?.kind === 'plate-only';
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDFを作成できませんでした');
  if (document.fonts?.ready) await document.fonts.ready;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1240, 1754);
  ctx.fillStyle = '#171717';
  ctx.font = 'bold 56px "Noto Sans JP", sans-serif'; ctx.fillText('お見積もり', 92, 160);
  ctx.font = '26px "Noto Sans JP", sans-serif'; ctx.fillStyle = '#666';
  ctx.fillText(`作成日  ${new Date().toLocaleDateString('ja-JP')}`, 92, 226);
  ctx.fillStyle = '#171717'; ctx.fillRect(92, 269, 1056, 3);
  const text = (label, value, y) => {
    ctx.font = '24px "Noto Sans JP", sans-serif'; ctx.fillStyle = '#666'; ctx.fillText(label, 92, y);
    ctx.font = 'bold 26px "Noto Sans JP", sans-serif'; ctx.fillStyle = '#171717';
    const maxWidth = 705;
    const words = String(value || '—');
    ctx.fillText(words, 430, y, maxWidth);
  };
  text('お客様', `${quote.order.customerName} 様`, 350);
  text('内容', quote.order.content, 410);
  text(plateOnly ? '注文種別' : 'プリント方法', plateOnly ? '製版のみ' : quote.order.printMethod, 470);
  text('納期', quote.order.dueDate, 530);
  text('引き渡し日', quote.order.handoffDate, 590);
  text('数量', plateOnly ? `${quote.result.plates} 版` : `${quote.result.quantity} 枚`, 650);
  ctx.fillStyle = '#f1f1ef'; ctx.fillRect(92, 710, 1056, 66);
  ctx.font = 'bold 28px "Noto Sans JP", sans-serif'; ctx.fillStyle = '#171717'; ctx.fillText('お見積もり内訳', 116, 752);
  const line = (label, value, y, emphasis = false) => {
    ctx.font = `${emphasis ? 'bold ' : ''}27px "Noto Sans JP", sans-serif`; ctx.fillStyle = '#171717';
    ctx.fillText(label, 116, y);
    ctx.textAlign = 'right'; ctx.fillText(yen(value), 1120, y); ctx.textAlign = 'left';
    ctx.fillStyle = '#d8d8d5'; ctx.fillRect(116, y + 20, 1004, 1);
  };
  const isDtf = !plateOnly && (isDtfPrintMethod(quote.order) || isDtfPrintMethod(quote.input));
  let cursorY = 835;
  if (!plateOnly) { line('ボディ代', quote.result.sales.body, cursorY); cursorY += 72; }
  line(isDtf ? 'DTFシート代' : '製版代', isDtf ? (quote.result.sales.dtfSheet ?? 0) : quote.result.sales.plate, cursorY); cursorY += 72;
  if (!plateOnly) { line(`プリント代（単価 ${yen(quote.result.sales.printUnitYen)}）`, quote.result.sales.print, cursorY); cursorY += 72; }
  for (const item of (quote.result.sales.otherItems || []).filter((entry) => entry.amountYen > 0)) {
    line(`${item.name}（${item.quantity}枚）`, item.amountYen, cursorY);
    cursorY += 72;
  }
  cursorY += 20;
  line('お見積もり合計（税抜）', quote.amounts.subtotal, cursorY, true); cursorY += 78;
  line('消費税（10%）', quote.amounts.tax, cursorY); cursorY += 40;
  ctx.fillStyle = '#171717'; ctx.fillRect(92, cursorY, 1056, 114);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 31px "Noto Sans JP", sans-serif'; ctx.fillText('お見積もり合計（税込）', 116, cursorY + 73);
  ctx.textAlign = 'right'; ctx.fillText(yen(quote.amounts.total), 1120, cursorY + 73); ctx.textAlign = 'left';
  ctx.fillStyle = '#777'; ctx.font = '22px "Noto Sans JP", sans-serif';
  ctx.fillText('※ 表示金額はお見積もりです。消費税は税抜合計の10%で計算しています。', 92, Math.min(cursorY + 188, 1600));
  ctx.fillText('PRINT ORDER DESK', 92, 1652);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const raw = atob(dataUrl.split(',')[1]);
  const jpeg = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  const pdf = pdfWithJpeg(jpeg);
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `お見積もり-${String(quote.order.customerName).replace(/[\\/:*?"<>|]/g, '_')}-${new Date().toLocaleDateString('sv-SE')}.pdf`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
