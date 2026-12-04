'use client';

import { useEffect, useMemo, useState } from 'react';
import { quotationForOrder, quotationPerPiece } from '../lib/quotation.mjs';
import { exportQuotationPdf } from '../lib/quotation-pdf.mjs';
import { isPlateOnly } from '../lib/domain.mjs';
import { isDtfPrintMethod } from '../lib/estimate.mjs';
import { notifyError, notifySuccess } from '../lib/toast-store.mjs';

const yen = (value) => `¥${Math.round(Number(value)).toLocaleString('ja-JP')}`;

export function QuotationSimulation({ state }) {
  const [selectedId, setSelectedId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setSelectedId(new URLSearchParams(window.location.search).get('order') || ''); }, []);
  const orders = state.orders.filter((order) => !order.deletedAt);
  const order = orders.find((item) => item.id === selectedId);
  const quote = useMemo(() => order ? quotationForOrder(order, state.estimateSettings) : null, [order, state.estimateSettings]);
  const perPiece = quotationPerPiece(quote);
  const plateOnly = isPlateOnly(order);
  const isDtf = !plateOnly && (isDtfPrintMethod(order) || isDtfPrintMethod(quote?.input));
  const select = (id) => {
    setSelectedId(id);
    const url = id ? `/estimate-simulation?order=${encodeURIComponent(id)}` : '/estimate-simulation';
    window.history.replaceState(window.history.state, '', url);
    setError('');
  };
  const exportPdf = async () => {
    if (!quote || exporting) return;
    setExporting(true); setError('');
    try { await exportQuotationPdf(quote); notifySuccess('お見積もり PDF をエクスポートしました'); }
    catch { const msg = 'PDFを作成できませんでした。もう一度お試しください。'; setError(msg); notifyError(msg); }
    finally { setExporting(false); }
  };
  return <div className="quotation-page">
    <div className="page-heading quotation-heading"><div><p className="eyebrow">ESTIMATE SIMULATION</p><h1>お見積もりシミュレーション</h1><p>オーダーを選ぶと、お客様に見せるお見積もりを表示できます。</p></div>{quote && <button className="button primary" onClick={exportPdf} disabled={exporting}>{exporting ? 'PDFを作成中…' : 'PDFをエクスポート'}</button>}</div>
    <div className="quotation-controls"><label htmlFor="quotation-order">オーダーを選択</label><select id="quotation-order" value={selectedId} onChange={(event) => select(event.target.value)}><option value="">選択してください</option>{orders.map((item) => <option key={item.id} value={item.id}>{item.customerName} · {item.content || 'プリントオーダー'}</option>)}</select></div>
    {error && <p className="error-text" role="alert">{error}</p>}
    {!selectedId ? <div className="panel quotation-empty">お見積もりを表示するオーダーを選んでください。</div> : !quote ? <div className="panel quotation-empty">このオーダーのお見積もりを表示するには、オーダー詳細で注文内容を入力してください。</div> :
      <article className="quotation-sheet" aria-label={`${order.customerName}様のお見積もり`}>
        <div className="quotation-top"><div><p className="eyebrow">PRINT ORDER DESK</p><h2>お見積もり</h2></div><span>作成日 {new Date().toLocaleDateString('ja-JP')}</span></div>
        <div className="quotation-customer">{order.customerName} 様</div>
        <div className="quotation-info"><div><span>内容</span><strong>{order.content || '—'}</strong></div><div><span>注文種別</span><strong>{plateOnly ? '製版のみ' : '印刷込み'}</strong></div>{!plateOnly && <div><span>プリント方法</span><strong>{order.printMethod || '—'}</strong></div>}<div><span>納期</span><strong>{order.dueDate || '—'}</strong></div><div><span>引き渡し日</span><strong>{order.handoffDate || '—'}</strong></div><div><span>数量</span><strong>{plateOnly ? quote.result.plates : quote.result.quantity} {plateOnly ? '版' : '枚'}</strong></div></div>
        <h3>お見積もり内訳</h3>
        <div className="quotation-lines">{!plateOnly && <div><span>ボディ代</span><strong>{yen(quote.result.sales.body)}</strong></div>}{isDtf ? <div><span>DTFシート代{quote.result.sales.dtfSheets?.length ? <small>（{quote.result.sales.dtfSheets.map((s) => `${yen(s.saleYen ?? s.unitYen)}×${s.quantity}枚`).join(' / ')}）</small> : null}</span><strong>{yen(quote.result.sales.dtfSheet ?? 0)}</strong></div> : <div><span>製版代</span><strong>{yen(quote.result.sales.plate)}</strong></div>}{!plateOnly && <div><span>プリント代 <small>（単価 {yen(quote.result.sales.printUnitYen)}）</small></span><strong>{yen(quote.result.sales.print)}</strong></div>}{(quote.result.sales.otherItems || []).filter((item) => item.amountYen > 0).map((item, i) => <div key={`quote-other-${item.id || i}`}><span>{item.name} <small>（{item.quantity}枚）</small></span><strong>{yen(item.amountYen)}</strong></div>)}<div className="quotation-subtotal"><span>お見積もり合計（税抜）</span><strong>{yen(quote.amounts.subtotal)}</strong></div><div><span>消費税（10%）</span><strong>{yen(quote.amounts.tax)}</strong></div><div className="quotation-total"><span>お見積もり合計（税込）</span><strong>{yen(quote.amounts.total)}</strong></div>{perPiece !== null && <div className="quotation-per-piece"><span>1枚あたりの見積額（税込）<small>税込合計 ÷ {quote.result.quantity}枚・円単位に四捨五入</small></span><strong>約 {yen(perPiece)}<small> / 枚</small></strong></div>}</div>
        <p className="quotation-note">表示金額はお見積もりです。消費税は税抜合計の10%で計算しています。</p>
      </article>}
  </div>;
}
