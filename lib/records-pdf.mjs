import { assistanceDuration, sessionDuration } from './actions.mjs';
import { isPlateOnly, orderUnit, sheetsPerHour } from './domain.mjs';
import { getOrderHourlyPerformance } from './performance.mjs';

const enc = new TextEncoder();
const bytes = (text) => enc.encode(text);

export const RECORDS_PDF_COLUMNS = [
  '目標時給達成',
  '粗利 / 人時',
  '日付',
  '案件名',
  '完了数量',
  '作業時間(h)',
  '作業スタッフ',
  '職員補助',
  '1時間あたり',
];

const yen = (value) => {
  const amount = Math.trunc(Number(value || 0));
  return `${amount < 0 ? '-' : ''}¥${Math.abs(amount).toLocaleString('ja-JP')}`;
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('ja-JP') : '—');

export function buildRecordsReportData(state, selectedOrderId = '') {
  const orders = (state?.orders || []).filter((order) => !order.deletedAt);
  const allOrders = state?.orders || [];
  const selectedOrder = selectedOrderId ? orders.find((entry) => entry.id === selectedOrderId) || null : null;
  const sessions = (state?.sessions || [])
    .filter((session) => session.status === 'completed' && (!selectedOrder || session.orderId === selectedOrder.id))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  const hourlyByOrder = new Map(orders.map((order) => [order.id, getOrderHourlyPerformance(order, state.sessions || [])]));
  const sumSheets = sessions
    .filter((session) => !isPlateOnly(allOrders.find((order) => order.id === session.orderId)))
    .reduce((sum, session) => sum + (Number(session.completedQuantity) || 0), 0);
  const sumPlates = sessions
    .filter((session) => isPlateOnly(allOrders.find((order) => order.id === session.orderId)))
    .reduce((sum, session) => sum + (Number(session.completedQuantity) || 0), 0);
  const sumMs = sessions.reduce((sum, session) => sum + sessionDuration(session), 0);
  const showPlates = sumPlates > 0 || Boolean(selectedOrder && isPlateOnly(selectedOrder));

  const selectedPerformance = selectedOrder ? hourlyByOrder.get(selectedOrder.id) : null;
  const actual = selectedPerformance?.actual || null;
  const hourlyPerformance = selectedOrder?.estimate
    ? {
        available: Boolean(actual),
        reason: selectedPerformance?.reason || '',
        staffHours: actual ? `${actual.staffHours.toFixed(2)} 人時` : '—',
        assistanceHours: actual ? `${actual.assistanceHours.toFixed(2)} 人時` : '—',
        personHours: actual ? `${actual.personHours.toFixed(2)} 人時` : '—',
        hourlyYen: actual?.hourlyYen == null ? '—' : yen(actual.hourlyYen),
        targetHourlyYen: yen(selectedOrder.estimate.settings?.targetHourlyYen),
        met: actual?.met ?? null,
        metLabel: actual?.met == null ? '未算出' : actual.met ? '達成' : '未達',
      }
    : null;

  const summary = [
    { label: '印刷枚数', value: `${sumSheets} 枚` },
    ...(showPlates ? [{ label: '完成版数', value: `${sumPlates} 版` }] : []),
    { label: '作業時間', value: `${(sumMs / 3_600_000).toFixed(1)} h` },
    ...(selectedOrder
      ? [{
          label: '1時間あたり',
          value: `${sheetsPerHour(isPlateOnly(selectedOrder) ? sumPlates : sumSheets, sumMs) ?? '—'} ${orderUnit(selectedOrder)}`,
        }]
      : []),
  ];

  const rows = sessions.map((session) => {
    const order = allOrders.find((entry) => entry.id === session.orderId);
    const ms = sessionDuration(session);
    const performance = hourlyByOrder.get(session.orderId);
    const met = performance?.actual?.met;
    const unit = orderUnit(order);
    return {
      met: met == null ? 'unknown' : met ? 'met' : 'unmet',
      metLabel: met == null ? '未算出' : met ? '達成' : '未達',
      hourlyYen: performance?.actual?.hourlyYen == null ? '—' : yen(performance.actual.hourlyYen),
      date: formatDate(session.completedAt),
      customerName: order?.customerName || '削除済みオーダー',
      completedQuantity: `${session.completedQuantity} ${unit}`,
      hours: (ms / 3_600_000).toFixed(1),
      people: `${session.people} 人`,
      assistance: session.assistanceSegments?.length
        ? `${(assistanceDuration(session) / 60000).toFixed(1)}分`
        : session.staffHelp
          ? '時間未記録'
          : 'なし',
      perHour: `${sheetsPerHour(session.completedQuantity, ms) ?? '—'} ${unit}`,
    };
  });

  const safeName = selectedOrder
    ? String(selectedOrder.customerName).replace(/[\\/:*?"<>|]/g, '_')
    : '全体';

  return {
    scope: selectedOrder ? 'order' : 'all',
    title: selectedOrder ? `制作実績レポート（${selectedOrder.customerName}）` : '制作実績レポート（全体）',
    subtitle: selectedOrder
      ? `${selectedOrder.content || 'プリントオーダー'} · ${rows.length}件の記録`
      : `すべてのオーダー · ${rows.length}件の記録`,
    columns: RECORDS_PDF_COLUMNS,
    hourlyPerformance,
    summary,
    rows,
    filenamePrefix: `制作実績-${safeName}`,
  };
}

export function pdfWithJpegs(jpegs, { widthPt = 842, heightPt = 595, imageWidth = 1754, imageHeight = 1240 } = {}) {
  if (!Array.isArray(jpegs) || jpegs.length === 0) throw new Error('PDF ページがありません');
  const parts = [];
  const offsets = [0];
  let length = 0;
  const append = (part) => { parts.push(part); length += part.length; };
  const start = (id) => { offsets[id] = length; append(bytes(`${id} 0 obj\n`)); };
  const end = () => append(bytes('\nendobj\n'));

  append(bytes('%PDF-1.4\n'));
  // 1: Catalog, 2: Pages, then 3 objects per page (Page, Image XObject, Content Stream)
  const pageIds = jpegs.map((_, index) => 3 + index * 3);
  start(1); append(bytes('<< /Type /Catalog /Pages 2 0 R >>')); end();
  start(2); append(bytes(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${jpegs.length} >>`)); end();

  jpegs.forEach((jpeg, index) => {
    const pageId = 3 + index * 3;
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    const imgName = `/Im${index}`;
    const contents = `q ${widthPt} 0 0 ${heightPt} 0 0 cm ${imgName} Do Q`;

    start(pageId);
    append(bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << ${imgName} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`));
    end();

    start(imageId);
    append(bytes(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`));
    append(jpeg);
    append(bytes('\nendstream'));
    end();

    start(contentId);
    append(bytes(`<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`));
    end();
  });

  const totalObjects = 2 + jpegs.length * 3;
  const xref = length;
  append(bytes(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`));
  for (let id = 1; id <= totalObjects; id += 1) {
    append(bytes(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`));
  }
  append(bytes(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  const out = new Uint8Array(length);
  let pos = 0;
  for (const part of parts) { out.set(part, pos); pos += part.length; }
  return out;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCard(ctx, x, y, w, h, label, value) {
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = '#f4f4f1';
  ctx.fill();
  ctx.strokeStyle = '#dcdcd8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#666';
  ctx.font = 'bold 20px "Noto Sans JP", sans-serif';
  ctx.fillText(label, x + 22, y + 34);
  ctx.fillStyle = '#171717';
  ctx.font = 'bold 34px "Noto Sans JP", sans-serif';
  ctx.fillText(String(value), x + 22, y + 78, w - 44);
}

function drawBadge(ctx, x, y, text, status) {
  const styles = {
    met: { bg: '#d8f0df', fg: '#19563a' },
    unmet: { bg: '#fff1e9', fg: '#a44726' },
    unknown: { bg: '#ededed', fg: '#595959' },
  };
  const palette = styles[status] || styles.unknown;
  ctx.font = 'bold 20px "Noto Sans JP", sans-serif';
  const w = Math.max(82, ctx.measureText(text).width + 26);
  drawRoundedRect(ctx, x, y - 24, w, 34, 8);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.fillStyle = palette.fg;
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2, y);
  ctx.textAlign = 'left';
}

export async function exportRecordsPdf(state, selectedOrderId = '') {
  const report = buildRecordsReportData(state, selectedOrderId);
  if (document.fonts?.ready) await document.fonts.ready;

  const W = 1754;
  const H = 1240;
  const M = 76;
  const contentW = W - M * 2;
  const createdLabel = `作成日 ${new Date().toLocaleDateString('ja-JP')}`;

  // 9 columns (omitting 確認状態 and 操作)
  const colSpecs = [
    { key: 'metLabel', label: '目標時給達成', width: 155, align: 'left', badge: true },
    { key: 'hourlyYen', label: '粗利 / 人時', width: 155, align: 'right', bold: true },
    { key: 'date', label: '日付', width: 165, align: 'left' },
    { key: 'customerName', label: '案件名', width: 325, align: 'left' },
    { key: 'completedQuantity', label: '完了数量', width: 145, align: 'right' },
    { key: 'hours', label: '作業時間(h)', width: 145, align: 'right' },
    { key: 'people', label: '作業スタッフ', width: 145, align: 'right' },
    { key: 'assistance', label: '職員補助', width: 170, align: 'left' },
    { key: 'perHour', label: '1時間あたり', width: 197, align: 'right', bold: true },
  ];

  const rowHeight = 56;
  const tableHeaderHeight = 52;
  const footerY = H - 50;
  const maxTableY = footerY - 36;

  // Calculate starting Y for first page vs continuation pages
  let firstPageTableStart = 186;
  if (report.hourlyPerformance) {
    firstPageTableStart += report.hourlyPerformance.available ? 286 : 110;
  }
  firstPageTableStart += 126; // summary cards row
  const contPageTableStart = 186;

  const pages = [];
  let rowIndex = 0;
  while (rowIndex < report.rows.length || pages.length === 0) {
    const isFirst = pages.length === 0;
    const startY = isFirst ? firstPageTableStart : contPageTableStart;
    const availableRows = Math.max(1, Math.floor((maxTableY - (startY + tableHeaderHeight)) / rowHeight));
    const slice = report.rows.slice(rowIndex, rowIndex + availableRows);
    pages.push({ isFirst, startY, rows: slice });
    rowIndex += slice.length;
    if (report.rows.length === 0) break;
  }

  const jpegs = pages.map((page, pageIndex) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = '#666';
    ctx.font = 'bold 18px "Noto Sans JP", sans-serif';
    ctx.fillText('PRINT ORDER DESK  /  WORK LOG', M, 68);
    ctx.fillStyle = '#171717';
    ctx.font = 'bold 40px "Noto Sans JP", sans-serif';
    ctx.fillText(report.title, M, 118, contentW - 260);
    ctx.fillStyle = '#555';
    ctx.font = '22px "Noto Sans JP", sans-serif';
    ctx.fillText(report.subtitle, M, 152, contentW - 260);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#666';
    ctx.font = '22px "Noto Sans JP", sans-serif';
    ctx.fillText(createdLabel, W - M, 118);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#171717';
    ctx.fillRect(M, 168, contentW, 3);

    if (page.isFirst) {
      let y = 194;
      if (report.hourlyPerformance) {
        ctx.fillStyle = '#171717';
        ctx.font = 'bold 24px "Noto Sans JP", sans-serif';
        ctx.fillText('目標時給との比較', M, y + 22);
        if (!report.hourlyPerformance.available) {
          ctx.fillStyle = '#666';
          ctx.font = '21px "Noto Sans JP", sans-serif';
          ctx.fillText(`${report.hourlyPerformance.reason}のため時給を算出できません。`, M, y + 60);
          y += 96;
        } else {
          const hpCards = [
            ['作業スタッフ人時', report.hourlyPerformance.staffHours],
            ['職員補助人時', report.hourlyPerformance.assistanceHours],
            ['合計人時', report.hourlyPerformance.personHours],
            ['1人1時間あたり粗利', report.hourlyPerformance.hourlyYen],
            ['目標時給', report.hourlyPerformance.targetHourlyYen],
            ['判定', report.hourlyPerformance.metLabel],
          ];
          const gap = 16;
          const cardW = (contentW - gap * 2) / 3;
          const cardH = 98;
          hpCards.forEach(([label, val], idx) => {
            const col = idx % 3;
            const r = Math.floor(idx / 3);
            drawCard(ctx, M + col * (cardW + gap), y + 38 + r * (cardH + gap), cardW, cardH, label, val);
          });
          y += 38 + cardH * 2 + gap + 24;
        }
      }

      // Summary cards
      const gap = 16;
      const count = report.summary.length;
      const cardW = (contentW - gap * (count - 1)) / count;
      report.summary.forEach((item, idx) => {
        drawCard(ctx, M + idx * (cardW + gap), y, cardW, 98, item.label, item.value);
      });
    }

    // Table header
    const tableY = page.startY;
    ctx.fillStyle = '#efefec';
    ctx.fillRect(M, tableY, contentW, tableHeaderHeight);
    ctx.fillStyle = '#444';
    ctx.font = 'bold 20px "Noto Sans JP", sans-serif';
    let x = M;
    for (const col of colSpecs) {
      if (col.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(col.label, x + col.width - 14, tableY + 34, col.width - 20);
        ctx.textAlign = 'left';
      } else {
        ctx.fillText(col.label, x + 14, tableY + 34, col.width - 20);
      }
      x += col.width;
    }
    ctx.fillStyle = '#d4d4cf';
    ctx.fillRect(M, tableY + tableHeaderHeight, contentW, 2);

    // Table rows
    if (page.rows.length === 0) {
      ctx.fillStyle = '#666';
      ctx.font = '22px "Noto Sans JP", sans-serif';
      ctx.fillText('制作実績はまだありません。', M + 16, tableY + tableHeaderHeight + 48);
    } else {
      page.rows.forEach((row, idx) => {
        const ry = tableY + tableHeaderHeight + idx * rowHeight;
        if (idx % 2 === 1) {
          ctx.fillStyle = '#fafaf8';
          ctx.fillRect(M, ry, contentW, rowHeight);
        }
        let cx = M;
        const textY = ry + 36;
        for (const col of colSpecs) {
          if (col.badge) {
            drawBadge(ctx, cx + 14, textY, row[col.key], row.met);
          } else {
            ctx.fillStyle = '#171717';
            ctx.font = `${col.bold ? 'bold ' : ''}21px "Noto Sans JP", sans-serif`;
            if (col.align === 'right') {
              ctx.textAlign = 'right';
              ctx.fillText(String(row[col.key] ?? '—'), cx + col.width - 14, textY, col.width - 22);
              ctx.textAlign = 'left';
            } else {
              ctx.fillText(String(row[col.key] ?? '—'), cx + 14, textY, col.width - 22);
            }
          }
          cx += col.width;
        }
        ctx.fillStyle = '#e5e5e1';
        ctx.fillRect(M, ry + rowHeight - 1, contentW, 1);
      });
    }

    // Footer
    ctx.fillStyle = '#777';
    ctx.font = '18px "Noto Sans JP", sans-serif';
    ctx.fillText('※ 目標時給の判定は、注文ごとの見積粗利と制作実績全体の人時から計算した参考値です。', M, footerY);
    ctx.textAlign = 'right';
    ctx.fillText(`PRINT ORDER DESK   ${pageIndex + 1} / ${pages.length}`, W - M, footerY);
    ctx.textAlign = 'left';

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const raw = atob(dataUrl.split(',')[1]);
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
  });

  const pdf = pdfWithJpegs(jpegs, { widthPt: 842, heightPt: 595, imageWidth: W, imageHeight: H });
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.filenamePrefix}-${new Date().toLocaleDateString('sv-SE')}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
