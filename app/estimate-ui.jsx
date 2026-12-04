'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { bodyLinesForInput, calculateEstimate, defaultEstimateSettings, isDtfPrintMethod, recalculateEstimateWork } from '../lib/estimate.mjs';
import { completedForOrder, workStatusForOrder } from '../lib/actions.mjs';
import { isPlateOnly, orderTargetQuantity, orderUnit, progress, totalQuantity } from '../lib/domain.mjs';
import { formatWorkMinutes, MinuteQuickInput } from './minute-wheel.jsx';
import { NumericInput } from './numeric-input.jsx';
import { quotationAmounts } from '../lib/quotation.mjs';
import { formatProgressStatus, getOrderProgressSteps, getOrderReviewStatus } from '../lib/order-progress-steps.mjs';

const yen = (value) => value == null ? '—' : `¥${Math.round(value).toLocaleString('ja-JP')}`;
const field = (label, child) => <label className="estimate-field"><span>{label}</span>{child}</label>;
const TIME_KEYS = ['plateMinutes', 'adjustmentMinutes', 'printMinutes', 'pressMinutes'];
const normalizeTimeFields = (input) => {
  const next = { ...input };
  for (const key of TIME_KEYS) {
    if (next[key] === '' || next[key] == null) {
      next[key] = 0;
    } else if (typeof next[key] === 'string' && /^\d+$/.test(next[key])) {
      next[key] = Number(next[key]);
    }
  }
  return next;
};

export function EstimateDetail({ order, state, onNavigate, onSend, onModal }) {
  const settings = useMemo(() => state.estimateSettings || defaultEstimateSettings(), [state.estimateSettings]);
  const saved = order.estimate;
  const plateOnly = isPlateOnly(order);
  const unit = orderUnit(order);
  const [draft, setDraft] = useState(() => {
    const { setId, extraLines, ...input } = structuredClone(order.orderInput || saved?.input || { bodyId: settings.bodies[0]?.id || '', quantity: totalQuantity(order.items), colors: 1, locations: 1, plates: 1, plateMinutes: 0, adjustmentMinutes: 0, printMinutes: 0, pressMinutes: 0 });
    return normalizeTimeFields(input);
  });
  const [edited, setEdited] = useState(false);
  const [showRecordErrors, setShowRecordErrors] = useState(false);
  const [timeMode, setTimeMode] = useState('minutes');
  useEffect(() => {
    if (order.orderInput) {
      setDraft(normalizeTimeFields(structuredClone(order.orderInput)));
      setEdited(false);
    }
  }, [order.updatedAt]);
  const sendRef = useRef(onSend);
  const draftRef = useRef(draft);
  const savingSignatureRef = useRef('');
  sendRef.current = onSend;
  draftRef.current = draft;
  const update = (key, value) => { setDraft((previous) => ({ ...previous, [key]: value })); setEdited(true); };
  const updateBodyLines = (change) => {
    setDraft((previous) => {
      const lines = change(bodyLinesForInput(previous));
      const first = lines[0];
      return { ...previous, bodyLines: lines, quantity: lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0), bodyId: first.bodyId, body: first.body };
    });
    setEdited(true);
  };
  const updatePrintTier = (from) => {
    setDraft((previous) => ({ ...previous, printTierFrom: from, printUnitYen: from === '' ? '' : settings.printTiers.find((tier) => String(tier.from) === from)?.yen ?? '' }));
    setEdited(true);
  };
  const updateDtfSheets = (change) => {
    setDraft((previous) => ({
      ...previous,
      printMethod: previous.printMethod || order.printMethod || 'DTF',
      plates: 0,
      dtfSheets: change(previous.dtfSheets || []),
    }));
    setEdited(true);
  };
  const isDtf = !plateOnly && (isDtfPrintMethod(order) || isDtfPrintMethod(draft));
  const normalizedDraft = useMemo(() => normalizeTimeFields(draft), [draft]);
  const calculationInput = useMemo(
    () => (isDtf && !normalizedDraft.printMethod ? { ...normalizedDraft, printMethod: order.printMethod || 'DTF', plates: 0 } : normalizedDraft),
    [normalizedDraft, isDtf, order.printMethod],
  );
  const preview = useMemo(() => {
    try { return { result: calculateEstimate(calculationInput, settings), error: '' }; }
    catch (e) { return { result: null, error: e.message }; }
  }, [calculationInput, settings]);
  const savedResult = useMemo(() => {
    if (!saved) return null;
    try { return recalculateEstimateWork(saved.result, saved.input, saved.settings); }
    catch { return saved.result; }
  }, [saved]);
  const bodyLines = bodyLinesForInput(draft);
  const savedMatchesInput = saved && (!order.orderInput || JSON.stringify(order.orderInput) === JSON.stringify(saved.input));
  const savedNeedsDtfRecalc = Boolean(isDtf && saved && (!saved.input?.printMethod || (saved.result?.sales?.plate ?? 0) > 0));
  const draftSignature = JSON.stringify(normalizedDraft);
  const savedSignature = saved ? JSON.stringify(saved.input) : '';
  const result = savedMatchesInput && savedSignature === draftSignature && !edited && !savedNeedsDtfRecalc ? savedResult : preview.result;
  const issue = savedMatchesInput && savedSignature === draftSignature && !edited && !savedNeedsDtfRecalc ? '' : preview.error;
  useEffect(() => {
    if (savedSignature === draftSignature) {
      savingSignatureRef.current = '';
      if (edited) setEdited(false);
      return;
    }
    if (!preview.result || savingSignatureRef.current === draftSignature) return;
    const timer = setTimeout(async () => {
      savingSignatureRef.current = draftSignature;
      const ok = await sendRef.current({ type: 'estimate.save', orderId: order.id, input: JSON.parse(draftSignature) });
      if (!ok) savingSignatureRef.current = '';
      if (ok && JSON.stringify(normalizeTimeFields(draftRef.current)) === draftSignature) setEdited(false);
    }, 600);
    return () => clearTimeout(timer);
  }, [order.id, draftSignature, savedSignature, preview.result, edited]);
  const done = completedForOrder(state, order.id);
  const info = progress(orderTargetQuantity(order), done, unit);
  const workStatus = workStatusForOrder(state, order.id);
  const isWorkDone = workStatus === '完了';
  const reviewStatus = getOrderReviewStatus(state, order);
  const progressSteps = getOrderProgressSteps(workStatus, reviewStatus);
  const progressLabel = formatProgressStatus(workStatus);
  const timeFields = plateOnly ? [['plateMinutes', '製版']] : [['plateMinutes', '製版'], ['adjustmentMinutes', 'サイズ調整'], ['printMinutes', 'プリント'], ['pressMinutes', 'ヒートプレス〜検品〜梱包']];
  const validWorkers = draft.workers !== '' && draft.workers != null && Number.isInteger(Number(draft.workers)) && Number(draft.workers) >= 1 && Number(draft.workers) <= 6;
  const recordedWorkers = order.orderInput?.workers ?? saved?.input?.workers;
  const hasRecordedWorkers = validWorkers && recordedWorkers !== '' && recordedWorkers != null && Number.isInteger(Number(recordedWorkers)) && Number(recordedWorkers) >= 1 && Number(recordedWorkers) <= 6;
  const invalidTimes = timeFields.filter(([key]) => draft[key] !== '' && draft[key] != null && (!Number.isFinite(Number(draft[key])) || Number(draft[key]) < 0));
  const recordSaved = Boolean(savedMatchesInput && savedSignature === draftSignature && !edited);
  const canRecord = Boolean(isWorkDone && recordSaved && preview.result && validWorkers && invalidTimes.length === 0);
  const openRecord = () => {
    if (canRecord) { onModal({ type: 'createRecord', orderId: order.id }); return; }
    setShowRecordErrors(true);
    const first = !isWorkDone ? 'record-progress-required' : !preview.result ? 'record-order' : !validWorkers ? 'record-workers' : invalidTimes[0] ? `record-${invalidTimes[0][0]}` : null;
    if (first) document.getElementById(first)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const recordedSessions = state.sessions.filter((session) => session.orderId === order.id && session.status === 'completed');
  const activeSession = state.sessions.find((session) => session.orderId === order.id && ['running', 'paused'].includes(session.status));
  const salesAmounts = result ? quotationAmounts(result.sales) : null;
  const phases = [['adjustment', 'adjustmentMinutes', 'サイズ調整'], ['print', 'printMinutes', 'プリント'], ['press', 'pressMinutes', 'ヒートプレス〜検品〜梱包']];
  const moneyRow = (label, value, strong = false) => <div className={`summary-row ${strong ? 'total' : ''}`}><span>{label}</span><b>{yen(value)}</b></div>;
  const timeField = (key, label) => {
    const invalid = showRecordErrors && invalidTimes.some(([bad]) => bad === key);
    return <div className="estimate-phase" id={`record-${key}`} key={key}><div className="estimate-field"><span>{label}</span><MinuteQuickInput label={label} value={draft[key]} mode={timeMode} invalid={invalid} onChange={(value) => { if (value === '' || /^\d+$/.test(value)) update(key, value); }} /></div>{invalid && <p className="error-text" role="alert">{label}の作業時間は0分以上で入力してください。</p>}</div>;
  };
  return <><section className="order-stepper" aria-label="作業進捗">
      <div className="order-stepper-head">進捗 {progressSteps.currentStep} / {progressSteps.totalSteps}・{progressSteps.currentLabel}</div>
      <ol className="order-stepper-track">
        {progressSteps.steps.map((step) => (
          <li key={step.number} className={`order-step ${step.state}`}>
            <span className="order-step-dot" aria-current={step.state === 'active' ? 'step' : undefined}>{step.number}</span>
            <span className="order-step-label">{step.label}</span>
          </li>
        ))}
      </ol>
    </section>
    <div className="breadcrumbs"><button onClick={() => onNavigate('/orders')}>オーダー一覧</button><span>／</span><span>{order.customerName}</span></div>
    <div className="page-heading"><div><p className="eyebrow">PRINT ESTIMATE</p><div className="estimate-title-row"><h1>{order.customerName}</h1>{order.quantityChanged && <span className="qty-changed-badge" title={`枚数変更あり（${order.quantityChanged.from}枚 → ${order.quantityChanged.to}枚）`}>枚数変更あり</span>}<button className="button" disabled={!activeSession && (savedSignature !== draftSignature || edited || !preview.result)} onClick={() => onModal({ type: 'workProgress', orderId: order.id })}>作業進捗の記録</button><div className="record-action">{!canRecord && <span className="record-warning" aria-hidden="true">⚠️</span>}<button className={`button primary${canRecord ? '' : ' record-inactive'}`} aria-disabled={!canRecord} aria-describedby={!canRecord ? 'record-missing-tooltip' : undefined} onClick={openRecord}>制作実績を記録する</button>{!canRecord && <div id="record-missing-tooltip" className="record-tooltip" role="tooltip"><strong>作業進捗の記録及びオーダー詳細画面から</strong><ul><li>作業スタッフ人数</li><li>作業{unit}数全て</li></ul><p className="record-tooltip-footer">を入力してください</p></div>}</div>{recordedSessions.length > 0 && <button type="button" className="button" onClick={() => onNavigate(`/records?order=${order.id}`)}>制作実績を見る →</button>}</div><div className="estimate-progress-line"><span>{order.content || 'プリントオーダー'} · {order.dueDate || '納期未設定'} · {info.text}</span></div></div><div className="heading-actions"><button className="button" onClick={() => onNavigate(`/estimate-simulation?order=${order.id}`)}>お見積もりを表示</button><button className="button" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>注文を編集</button></div></div>
    {order.quantityChanged && <div className="qty-changed-banner" role="alert"><span>⚠ 枚数が変更されました{order.quantityChanged.from !== order.quantityChanged.to ? `（${order.quantityChanged.from}枚 → ${order.quantityChanged.to}枚）` : '（その他明細の枚数変更）'}。金額や制作実績への影響を確認してください。</span><button type="button" className="button" onClick={() => onSend({ type: 'order.quantityChange.ack', orderId: order.id }, { notice: '枚数変更を確認済みにしました' })}>確認済みにする</button></div>}
    {showRecordErrors && !isWorkDone && <p className="error-text" id="record-progress-required" role="alert">制作実績を記録するには、「作業進捗の記録」から完了枚数を入力またはタイマーを完了して進捗を「作業完了」にしてください。</p>}
    {saved && savedSignature === draftSignature && !edited && <p className="estimate-saved">見積は自動保存されています · 設定変更前の金額を保持しています</p>}
    {preview.result && savedSignature !== draftSignature && <p className="estimate-saved" role="status">見積を自動保存しています…</p>}
    {issue && <p className="error-text" role="alert">{issue}</p>}
    <div className="estimate-layout"><aside className="estimate-left">
      <section className="panel"><p className="eyebrow">ORDER DETAILS</p><h2>基本情報</h2><div className="summary-row"><span>顧客名</span><b>{order.customerName}</b></div><div className="summary-row"><span>内容</span><b>{order.content || '—'}</b></div><div className="summary-row"><span>プリント方法</span><b>{order.printMethod || '—'}</b></div><div className="summary-row"><span>納期</span><b>{order.dueDate || '—'}</b></div><div className="summary-row"><span>引き渡し日</span><b>{order.handoffDate || '—'}</b></div></section>
      <section className="panel" id="record-order"><p className="eyebrow">ORDER INPUT</p><h2>注文内容</h2>{showRecordErrors && !preview.result && <p className="error-text" role="alert">制作実績を記録するには、注文内容を入力して保存してください。</p>}<div className="estimate-stack">
        {!plateOnly && bodyLines.map((line, index) => {
          const selectedBody = line.body?.id === line.bodyId ? line.body : settings.bodies.find((body) => body.id === line.bodyId);
          return <div className="estimate-body-line" key={line.id || index}><div className="item-title"><strong>素材 {index + 1}</strong>{bodyLines.length > 1 && <button type="button" onClick={() => updateBodyLines((lines) => lines.filter((_, i) => i !== index))}>削除</button>}</div>
            {field('ボディ', <select value={line.bodyId || ''} onChange={(e) => updateBodyLines((lines) => lines.map((item, i) => i === index ? { ...item, bodyId: e.target.value, body: undefined } : item))}><option value="">選択してください</option>{line.body && !settings.bodies.some((body) => body.id === line.bodyId) && <option value={line.bodyId}>{line.body.name}</option>}{settings.bodies.map((body) => <option key={body.id} value={body.id}>{body.name}</option>)}</select>)}
            {field('枚数', <NumericInput min={1} required value={line.quantity} onChange={(value) => updateBodyLines((lines) => lines.map((item, i) => i === index ? { ...item, quantity: value } : item))} />)}
            {selectedBody && <div className="estimate-body-summary"><div className="summary-row"><span>ボディ仕入れ単価</span><b>{yen(selectedBody.costYen)}</b></div><div className="summary-row"><span>ボディ販売単価</span><b>{yen(selectedBody.saleYen)}</b></div>{selectedBody.memo && <small className="cell-sub">{selectedBody.memo}</small>}</div>}
          </div>;
        })}
        {!plateOnly && <><button type="button" className="button" onClick={() => updateBodyLines((lines) => [...lines, { id: crypto.randomUUID(), bodyId: settings.bodies[0]?.id || '', quantity: 1 }])}>＋ 注文内容を追加</button><div className="summary-row"><span>合計枚数</span><b>{draft.quantity}枚</b></div></>}
        {isDtf && <div className="estimate-dtf-section">
          {(draft.dtfSheets || []).map((sheet, index) => {
            const costValue = sheet.costYen !== undefined ? sheet.costYen : (sheet.unitYen ?? '');
            const saleValue = sheet.saleYen !== undefined ? sheet.saleYen : (sheet.unitYen ?? '');
            return <div className="estimate-body-line" key={sheet.id || index}>
              <div className="item-title"><strong>DTFシート {index + 1}</strong><button type="button" onClick={() => updateDtfSheets((sheets) => sheets.filter((_, i) => i !== index))}>削除</button></div>
              {field('シート名・メモ（任意）', <input placeholder="例: A3シート" value={sheet.name || ''} onChange={(e) => updateDtfSheets((sheets) => sheets.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} />)}
              {field('仕入れ単価（円）', <NumericInput min={0} required value={costValue} onChange={(value) => updateDtfSheets((sheets) => sheets.map((item, i) => i === index ? { ...item, costYen: value, saleYen: item.saleYen !== undefined ? item.saleYen : (item.unitYen ?? 0) } : item))} />)}
              {field('枚数', <NumericInput min={1} required value={sheet.quantity} onChange={(value) => updateDtfSheets((sheets) => sheets.map((item, i) => i === index ? { ...item, quantity: value } : item))} />)}
              {field('販売単価（円）', <NumericInput min={0} required value={saleValue} onChange={(value) => updateDtfSheets((sheets) => sheets.map((item, i) => i === index ? { ...item, saleYen: value, costYen: item.costYen !== undefined ? item.costYen : (item.unitYen ?? 0) } : item))} />)}
            </div>;
          })}
          <button type="button" className="button" onClick={() => updateDtfSheets((sheets) => [...sheets, { id: crypto.randomUUID(), name: '', costYen: 0, saleYen: 0, quantity: 1 }])}>＋ DTFシートを追加</button>
        </div>}
        {!plateOnly && field('色数', <NumericInput min={1} required value={draft.colors} onChange={(value) => update('colors', value)} />)}
        {!plateOnly && field('プリント箇所数', <NumericInput min={1} required value={draft.locations} onChange={(value) => update('locations', value)} />)}
        {!isDtf && field('版数', <NumericInput min={plateOnly ? 1 : 0} required value={draft.plates} onChange={(value) => update('plates', value)} />)}
        {!plateOnly && field('プリント単価の段階', <select value={draft.printTierFrom ?? ''} onChange={(e) => updatePrintTier(e.target.value)}><option value="">枚数から自動選択</option>{settings.printTiers.map((tier) => <option key={tier.from} value={tier.from}>{tier.from}枚から · {yen(tier.yen)}</option>)}</select>)}
        {!plateOnly && field('プリント単価（円）', <NumericInput min={0} placeholder="空欄なら段階表から自動計算" value={draft.printUnitYen ?? ''} onChange={(value) => update('printUnitYen', value)} />)}
      </div></section>
    </aside><div className="estimate-main">
      <section className="panel"><p className="eyebrow">SALES</p><h2>売上</h2>{result ? <>{!plateOnly && moneyRow('ボディ売上', result.sales.body)}{isDtf ? <>{moneyRow('DTFシート代', result.sales.dtfSheet ?? 0)}{(result.sales.dtfSheets || []).map((sheet, i) => <small className="cell-sub" key={sheet.id || i}>{sheet.name ? `${sheet.name}: ` : ''}{yen(sheet.saleYen ?? sheet.unitYen)} × {sheet.quantity}枚 = {yen(sheet.amountYen)}</small>)}</> : moneyRow('製版代', result.sales.plate)}{!plateOnly && moneyRow('プリント単価', result.sales.printUnitYen)}{!plateOnly && moneyRow('プリント代', result.sales.print)}{(result.sales.otherItems || []).map((item, i) => <div key={`sale-other-${item.id || i}`}>{moneyRow(`${item.name}（${item.quantity}枚）`, item.amountYen)}{item.memo && <small className="cell-sub">{item.memo}</small>}</div>)}{moneyRow('売上合計（税抜）', salesAmounts.subtotal, true)}{moneyRow('消費税（10%）', salesAmounts.tax)}{moneyRow('売上合計（税込）', salesAmounts.total, true)}</> : <p className="muted">{plateOnly ? '版数を入力してください。' : '注文内容とボディを入力してください。'}</p>}</section>
      {result && <><section className="panel"><p className="eyebrow">COST</p><h2>原価</h2>{!plateOnly && <><p className="muted">ミスで刷り直す枚数: {result.reprints}枚</p>{moneyRow('ボディ仕入れ', result.costs.body)}</>}{isDtf && ((result.costs.dtfSheet ?? 0) > 0 || (result.costs.dtfSheets || []).length > 0) && <>{moneyRow('DTFシート代', result.costs.dtfSheet ?? 0)}{(result.costs.dtfSheets || []).map((sheet, i) => <small className="cell-sub" key={`cost-dtf-${sheet.id || i}`}>{sheet.name ? `${sheet.name}: ` : ''}{yen(sheet.costYen ?? sheet.unitYen)} × {sheet.quantity}枚 = {yen(sheet.amountYen)}</small>)}</>}{result.costs.materials.filter((material) => !plateOnly || material.yen > 0).map((material, i) => <div key={i}>{moneyRow(material.name, material.yen)}</div>)}{(result.costs.otherItems || []).filter((item) => item.amountYen > 0).map((item, i) => <div key={`cost-other-item-${item.id || i}`}>{moneyRow(`${item.name}（${item.quantity}枚）`, item.amountYen)}</div>)}{result.costs.otherCosts?.map((line, i) => <div key={`other-${i}`}>{moneyRow(line.name, line.amountYen)}</div>)}{savedMatchesInput && !edited && result.costs.extraLines?.map((line, i) => <div key={i}>{moneyRow(line.name, line.amountYen)}</div>)}{moneyRow('原価合計', result.costs.total, true)}</section>
        <section className="panel"><p className="eyebrow">GROSS PROFIT</p><h2>粗利</h2>{moneyRow('粗利', result.grossProfit, true)}<div className="summary-row"><span>粗利率</span><b>{(result.grossMargin * 100).toFixed(1)}%</b></div>{moneyRow(`1${unit}あたり粗利`, result.grossProfitPerItem)}{!plateOnly && moneyRow('うちミスで失った額', result.mistakeLossYen)}</section>
        <section className="panel"><p className="eyebrow">WORK & TARGET</p><h2>作業時間・目標判定</h2>{[['製版', result.work.plateMinutes], ...(!plateOnly ? [['サイズ調整', result.work.adjustmentMinutes], ['プリント', result.work.printMinutes], ['プレス〜検品〜梱包', result.work.pressMinutes]] : [])].map(([label, minutes]) => <div className="summary-row" key={label}><span>{label}</span><b>{formatWorkMinutes(minutes, timeMode)}</b></div>)}<div className="summary-row soft-highlight"><span>作業人数</span><b>{hasRecordedWorkers ? `${recordedWorkers} 人` : '未入力'}</b></div><div className="summary-row soft-highlight"><span>生産にかかる時間</span><b>{formatWorkMinutes(result.work.productionHours * 60, timeMode)}</b></div><div className="summary-row soft-highlight"><span>のべ作業時間(人時)</span><b>{hasRecordedWorkers ? `${result.work.personHours.toFixed(2)} 人時` : '—'}</b></div>{hasRecordedWorkers && moneyRow('1人1時間あたりの粗利', result.hourlyProfit, true)}{moneyRow('必要な粗利', result.target.requiredProfitYen)}{moneyRow('必要な売上', result.target.requiredSalesYen)}{moneyRow(`1${unit}あたり必要な価格`, result.target.requiredUnitYen)}{moneyRow(`今の見積（1${unit}あたり）`, result.target.currentUnitYen)}{moneyRow(`1${unit}あたりの不足額`, result.target.shortfallPerItemYen, true)}</section></>}
    </div><aside className="estimate-right"><section className="panel"><p className="eyebrow">MATERIALS</p><h2>入力した材料</h2>{(draft.materials || settings.materials).length ? (draft.materials || settings.materials).map((material, i) => <div className="estimate-material-summary" key={i}><div className="summary-row"><span>{material.name}</span><b>{yen(material.unitYen)}</b></div><small className="cell-sub">{material.formula}{material.memo ? ` · ${material.memo}` : ''}</small></div>) : <p className="muted">材料は登録されていません。</p>}<button className="text-link" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>注文内容と材料を編集 →</button></section>
      <section className="panel"><p className="eyebrow">TIME & STAFF</p><h2>作業時間・人員</h2><p className="muted">タイマー完了時に計測した時間と人数が反映されます。手入力でも変更できます。各工程の作業時間は任意です（未入力は0分として扱われます）。制作実績の記録には作業スタッフ人数が必要です。</p><div className="time-mode-switch" role="group" aria-label="作業時間の表示形式"><span>表示形式</span><button type="button" className={timeMode === 'minutes' ? 'selected' : ''} aria-pressed={timeMode === 'minutes'} onClick={() => setTimeMode('minutes')}>分</button><button type="button" className={timeMode === 'hours' ? 'selected' : ''} aria-pressed={timeMode === 'hours'} onClick={() => setTimeMode('hours')}>時・分</button></div><div id="record-workers">{field('作業スタッフ人数（職員を除く） *', <NumericInput min={1} max={6} required aria-invalid={showRecordErrors && !validWorkers} value={draft.workers ?? ''} onChange={(value) => update('workers', value)} />)}{showRecordErrors && !validWorkers && <p className="error-text" role="alert">作業人数を1〜6人で入力してください。</p>}</div>{timeField('plateMinutes', '製版')}{!plateOnly && phases.map(([, key, label]) => timeField(key, label))}{showRecordErrors && validWorkers && invalidTimes.length === 0 && !recordSaved && <p className="error-text" role="alert">入力内容の自動保存が完了してから記録してください。</p>}</section>
      <section className="panel"><p className="eyebrow">PERFORMANCE</p><h2>制作実績</h2><p className="muted">この注文の作業記録: {recordedSessions.length}件</p><button className="text-link" onClick={() => onNavigate(`/records?order=${order.id}`)}>制作実績を見る →</button></section>
    </aside></div><div className="estimate-target" aria-label="時給の目標と進捗"><div className="estimate-target-inner"><div className="estimate-target-metric"><small>目標時給</small><strong>{yen(settings.targetHourlyYen)} / 人時</strong></div>{hasRecordedWorkers && <div className="estimate-target-metric"><small>1人1時間あたりの粗利</small><strong>{result ? yen(result.hourlyProfit) : '—'} / 人時</strong></div>}<div className="estimate-target-progress"><span className={`estimate-footer-progress ${workStatus === '完了' ? 'done' : workStatus === '着手中' ? 'doing' : workStatus === '中断' ? 'paused' : ''}`}>進捗: {progressLabel}</span>{reviewStatus && <button type="button" className={`review-status-link ${reviewStatus === '実績確認済' ? 'reviewed' : 'unreviewed'}`} onClick={() => onNavigate(`/records?order=${order.id}`)}>{reviewStatus} →</button>}</div>{hasRecordedWorkers && result && !activeSession && <span className={`estimate-target-status ${result.target.met ? 'met' : 'unmet'}`} role="status">{result.target.met ? '目標時給を達成' : '目標時給に未達'}</span>}</div></div></>;
}
