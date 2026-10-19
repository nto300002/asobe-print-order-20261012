'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { calculateEstimate, defaultEstimateSettings, evaluateMaterialFormula, recalculateEstimateWork } from '../lib/estimate.mjs';
import { completedForOrder, workStatusForOrder } from '../lib/actions.mjs';
import { progress, totalQuantity } from '../lib/domain.mjs';
import { formatWorkMinutes, MinuteWheelPicker } from './minute-wheel.jsx';

const yen = (value) => value == null ? '—' : `¥${Math.round(value).toLocaleString('ja-JP')}`;
const number = (value) => Number(value) || 0;
const field = (label, child) => <label className="estimate-field"><span>{label}</span>{child}</label>;

export function EstimateSettings({ state, onSend }) {
  const [draft, setDraft] = useState(() => structuredClone(state.estimateSettings || defaultEstimateSettings()));
  const [error, setError] = useState('');
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const row = (key, index, patch) => setDraft((previous) => ({ ...previous, [key]: previous[key].map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const remove = (key, index) => change(key, draft[key].filter((_, i) => i !== index));
  const save = async () => {
    try {
      for (const material of draft.materials) evaluateMaterialFormula(material.formula, { 単価: number(material.unitYen), 枚数: 2, 刷り直し枚数: 0, 色数: 1, 箇所数: 1, 版数: 1 });
      const ok = await onSend({ type: 'estimate.settings.save', settings: draft }, { notice: '見積設定を保存しました' });
      if (ok) setError('');
    } catch (e) { setError(e.message); }
  };
  return <><div className="page-heading"><div><p className="eyebrow">ESTIMATE SETTINGS</p><h1>見積設定</h1><p>料金・材料・作業時間の基準値を登録します。</p></div><button className="button primary" onClick={save}>設定を保存</button></div>
    {error && <p className="error-text" role="alert">{error}</p>}
    <section className="panel"><h2>目標と基本料金</h2><div className="estimate-input-grid">
      {field('目標時給（円/人時）', <input type="number" min="0" value={draft.targetHourlyYen} onChange={(e) => change('targetHourlyYen', e.target.value)} />)}
      {field('稼働人数（人・最大6人）', <input type="number" min="1" max="6" value={draft.workers} onChange={(e) => change('workers', e.target.value)} />)}
      {field('ミス率（例: 0.05）', <input type="number" min="0" step="0.01" value={draft.mistakeRate} onChange={(e) => change('mistakeRate', e.target.value)} />)}
      {field('製版代の販売価格（円/版）', <input type="number" min="0" value={draft.plateSaleYen} onChange={(e) => change('plateSaleYen', e.target.value)} />)}
      {field('プリント時間（分/色・箇所・枚）', <input type="number" min="0" step="0.1" value={draft.printMinutesPerUnit} onChange={(e) => change('printMinutesPerUnit', e.target.value)} />)}
      {field('プレス〜梱包時間（分/枚）', <input type="number" min="0" step="0.1" value={draft.pressMinutesPerItem} onChange={(e) => change('pressMinutesPerItem', e.target.value)} />)}
      {field('サイズ調整時間（分/回）', <input type="number" min="0" step="0.1" value={draft.adjustmentMinutes} onChange={(e) => change('adjustmentMinutes', e.target.value)} />)}
      {field('サイズ調整の間隔（枚）', <input type="number" min="1" value={draft.adjustmentEvery} onChange={(e) => change('adjustmentEvery', e.target.value)} />)}
    </div></section>
    <section className="panel"><div className="section-head"><h2>プリント単価</h2><button className="button" onClick={() => change('printTiers', [...draft.printTiers, { from: '', yen: 500 }])}>＋ 段階を追加</button></div><p className="muted">注文枚数以下で最大の開始枚数を適用します。1枚から順に登録してください。</p><div className="estimate-list">{draft.printTiers.map((tier, i) => <div className="estimate-list-row" key={i}>{field('開始枚数', <input type="number" min="1" value={tier.from} onChange={(e) => row('printTiers', i, { from: e.target.value })} />)}{field('単価（円）', <input type="number" min="0" value={tier.yen} onChange={(e) => row('printTiers', i, { yen: e.target.value })} />)}<button className="button" onClick={() => remove('printTiers', i)}>削除</button></div>)}</div></section>
    <section className="panel"><div className="section-head"><h2>よく使うボディ</h2><button className="button" onClick={() => change('bodies', [...draft.bodies, { id: crypto.randomUUID(), name: '', costYen: 0, saleYen: 0, memo: '' }])}>＋ ボディを追加</button></div><div className="estimate-list">{draft.bodies.map((body, i) => <div className="estimate-list-row body-row" key={body.id}>{field('ボディ名', <input value={body.name} onChange={(e) => row('bodies', i, { name: e.target.value })} />)}{field('仕入れ単価', <input type="number" min="0" value={body.costYen} onChange={(e) => row('bodies', i, { costYen: e.target.value })} />)}{field('販売単価', <input type="number" min="0" value={body.saleYen} onChange={(e) => row('bodies', i, { saleYen: e.target.value })} />)}{field('メモ', <input value={body.memo || ''} onChange={(e) => row('bodies', i, { memo: e.target.value })} />)}<button className="button" onClick={() => remove('bodies', i)}>削除</button></div>)}</div></section>
    <section className="panel"><div className="section-head"><h2>材料費と計算式</h2><button className="button" onClick={() => change('materials', [...draft.materials, { id: crypto.randomUUID(), name: '', unitYen: 0, formula: '単価 * 枚数', memo: '' }])}>＋ 材料を追加</button></div><p className="muted">使用できる値: 単価、枚数、刷り直し枚数、色数、箇所数、版数。四則演算と括弧を入力できます。</p><div className="estimate-list">{draft.materials.map((material, i) => <div className="estimate-list-row material-row" key={material.id}>{field('材料名', <input value={material.name} onChange={(e) => row('materials', i, { name: e.target.value })} />)}{field('単価（円）', <input type="number" min="0" value={material.unitYen} onChange={(e) => row('materials', i, { unitYen: e.target.value })} />)}{field('計算式', <input value={material.formula} onChange={(e) => row('materials', i, { formula: e.target.value })} />)}{field('メモ', <input value={material.memo || ''} onChange={(e) => row('materials', i, { memo: e.target.value })} />)}<button className="button" onClick={() => remove('materials', i)}>削除</button></div>)}</div></section><button className="button primary" onClick={save}>設定を保存</button></>;
}

export function EstimateDetail({ order, state, onNavigate, onSend, onModal, clock }) {
  const settings = useMemo(() => state.estimateSettings || defaultEstimateSettings(), [state.estimateSettings]);
  const saved = order.estimate;
  const [draft, setDraft] = useState(() => {
    const { setId, extraLines, ...input } = structuredClone(order.orderInput || saved?.input || { bodyId: settings.bodies[0]?.id || '', quantity: totalQuantity(order.items), colors: 1, locations: 1, plates: 1, plateMinutes: 0 });
    return input;
  });
  const [edited, setEdited] = useState(false);
  const [showRecordErrors, setShowRecordErrors] = useState(false);
  const [timeMode, setTimeMode] = useState('minutes');
  useEffect(() => {
    if (order.orderInput) {
      setDraft(structuredClone(order.orderInput));
      setEdited(false);
    }
  }, [order.updatedAt]);
  const [doneValue, setDoneValue] = useState(() => completedForOrder(state, order.id));
  const [editingProgress, setEditingProgress] = useState(false);
  const sendRef = useRef(onSend);
  const draftRef = useRef(draft);
  const savingSignatureRef = useRef('');
  sendRef.current = onSend;
  draftRef.current = draft;
  const update = (key, value) => { setDraft((previous) => ({ ...previous, [key]: value })); setEdited(true); };
  const updatePrintTier = (from) => {
    setDraft((previous) => ({ ...previous, printTierFrom: from, printUnitYen: from === '' ? '' : settings.printTiers.find((tier) => String(tier.from) === from)?.yen ?? '' }));
    setEdited(true);
  };
  const preview = useMemo(() => {
    try { return { result: calculateEstimate(draft, settings), error: '' }; }
    catch (e) { return { result: null, error: e.message }; }
  }, [draft, settings]);
  const savedResult = useMemo(() => {
    if (!saved) return null;
    try { return recalculateEstimateWork(saved.result, saved.input, saved.settings); }
    catch { return saved.result; }
  }, [saved]);
  const selectedBody = draft.body?.id === draft.bodyId ? draft.body : settings.bodies.find((body) => body.id === draft.bodyId);
  const savedMatchesInput = saved && (!order.orderInput || JSON.stringify(order.orderInput) === JSON.stringify(saved.input));
  const draftSignature = JSON.stringify(draft);
  const savedSignature = saved ? JSON.stringify(saved.input) : '';
  const result = savedMatchesInput && !edited ? savedResult : preview.result;
  const issue = savedMatchesInput && !edited ? '' : preview.error;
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
      if (ok && JSON.stringify(draftRef.current) === draftSignature) setEdited(false);
    }, 600);
    return () => clearTimeout(timer);
  }, [order.id, draftSignature, savedSignature, preview.result, edited]);
  const done = completedForOrder(state, order.id);
  const info = progress(totalQuantity(order.items), done);
  const workStatus = workStatusForOrder(state, order.id);
  const requiredTimeFields = [['plateMinutes', '製版'], ['adjustmentMinutes', 'サイズ調整'], ['printMinutes', 'プリント'], ['pressMinutes', 'ヒートプレス〜検品〜梱包']];
  const validWorkers = draft.workers !== '' && draft.workers != null && Number.isInteger(Number(draft.workers)) && Number(draft.workers) >= 1 && Number(draft.workers) <= 6;
  const recordedWorkers = order.orderInput?.workers ?? saved?.input?.workers;
  const hasRecordedWorkers = validWorkers && recordedWorkers !== '' && recordedWorkers != null && Number.isInteger(Number(recordedWorkers)) && Number(recordedWorkers) >= 1 && Number(recordedWorkers) <= 6;
  const missingTimes = requiredTimeFields.filter(([key]) => draft[key] === '' || draft[key] == null || !Number.isFinite(Number(draft[key])) || Number(draft[key]) <= 0);
  const recordSaved = Boolean(savedMatchesInput && savedSignature === draftSignature && !edited);
  const canRecord = Boolean(recordSaved && preview.result && validWorkers && missingTimes.length === 0);
  const continueRecord = () => {
    if (canRecord) { onModal({ type: 'createRecord', orderId: order.id }); return; }
    setShowRecordErrors(true);
    const first = !preview.result ? 'record-order' : !validWorkers ? 'record-workers' : missingTimes[0] ? `record-${missingTimes[0][0]}` : null;
    if (first) document.getElementById(first)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const openRecord = () => {
    if (workStatus === '未着手') { onModal({ type: 'confirmWorkStarted', orderId: order.id, onConfirm: continueRecord }); return; }
    continueRecord();
  };
  const total = totalQuantity(order.items);
  const saveProgress = async (event) => {
    event.preventDefault();
    const ok = await onSend({ type: 'order.progress', orderId: order.id, completed: doneValue }, { notice: '進捗を更新しました' });
    if (ok) setEditingProgress(false);
  };
  const recordedSessions = state.sessions.filter((session) => session.orderId === order.id && session.status === 'completed');
  const activeSession = state.sessions.find((session) => session.orderId === order.id && ['running', 'paused'].includes(session.status));
  const phases = [['adjustment', 'adjustmentMinutes', 'サイズ調整'], ['print', 'printMinutes', 'プリント'], ['press', 'pressMinutes', 'ヒートプレス〜検品〜梱包']];
  const moneyRow = (label, value, strong = false) => <div className={`summary-row ${strong ? 'total' : ''}`}><span>{label}</span><b>{yen(value)}</b></div>;
  const timeField = (key, label) => {
    const invalid = showRecordErrors && missingTimes.some(([missing]) => missing === key);
    return <div className="estimate-phase" id={`record-${key}`} key={key}><div className="estimate-field"><span>{label} *</span><MinuteWheelPicker label={label} value={draft[key]} mode={timeMode} invalid={invalid} onChange={(value) => { if (value === '' || /^\d+$/.test(value)) update(key, value); }} /></div>{invalid && <p className="error-text" role="alert">{label}の作業時間を1分以上で入力してください。</p>}</div>;
  };
  return <><div className="breadcrumbs"><button onClick={() => onNavigate('/orders')}>オーダー一覧</button><span>／</span><span>{order.customerName}</span></div>
    <div className="page-heading"><div><p className="eyebrow">PRINT ESTIMATE</p><div className="estimate-title-row"><h1>{order.customerName}</h1><button className="button" disabled={!activeSession && (savedSignature !== draftSignature || edited || !preview.result)} onClick={() => onModal(activeSession ? { type: 'work', sessionId: activeSession.id } : { type: 'start', orderId: order.id })}>作業タイマーを開く</button><div className="record-action">{!canRecord && <span className="record-warning" aria-hidden="true">⚠️</span>}<button className={`button primary${canRecord ? '' : ' record-inactive'}`} aria-disabled={!canRecord} onClick={openRecord}>制作実績を記録する</button></div></div><div className="estimate-progress-line"><span>{order.content || 'プリントオーダー'} · {order.dueDate || '納期未設定'} · {info.text}</span><span className={`status ${workStatus === '完了' ? 'done' : workStatus === '着手中' ? 'doing' : workStatus === '中断' ? 'paused' : ''}`}>{workStatus}</span><button type="button" className="estimate-progress-edit" onClick={() => { setDoneValue(done); setEditingProgress(true); }}>Edit</button></div>{editingProgress && <form className="estimate-progress-form" onSubmit={saveProgress}><label htmlFor="estimate-completed">完了枚数</label><input id="estimate-completed" type="number" min="0" max={total} step="1" required value={doneValue} onChange={(e) => setDoneValue(e.target.value)} /><span>/ {total} 枚</span><button type="submit" className="button">保存</button><button type="button" className="button" onClick={() => setEditingProgress(false)}>キャンセル</button></form>}</div><div className="heading-actions"><button className="button" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>注文を編集</button></div></div>
    {saved && savedSignature === draftSignature && !edited && <p className="estimate-saved">見積は自動保存されています · 設定変更前の金額を保持しています</p>}
    {preview.result && savedSignature !== draftSignature && <p className="estimate-saved" role="status">見積を自動保存しています…</p>}
    {issue && <p className="error-text" role="alert">{issue}</p>}
    <div className="estimate-layout"><aside className="estimate-left">
      <section className="panel"><p className="eyebrow">ORDER DETAILS</p><h2>基本情報</h2><div className="summary-row"><span>顧客名</span><b>{order.customerName}</b></div><div className="summary-row"><span>内容</span><b>{order.content || '—'}</b></div><div className="summary-row"><span>プリント方法</span><b>{order.printMethod || '—'}</b></div><div className="summary-row"><span>納期</span><b>{order.dueDate || '—'}</b></div><div className="summary-row"><span>引き渡し日</span><b>{order.handoffDate || '—'}</b></div></section>
      <section className="panel" id="record-order"><p className="eyebrow">ORDER INPUT</p><h2>注文内容</h2>{showRecordErrors && !preview.result && <p className="error-text" role="alert">制作実績を記録するには、注文内容を入力して保存してください。</p>}<div className="estimate-stack">
        {field('ボディ', <select value={draft.bodyId} onChange={(e) => update('bodyId', e.target.value)}><option value="">選択してください</option>{draft.body && !settings.bodies.some((body) => body.id === draft.bodyId) && <option value={draft.bodyId}>{draft.body.name}</option>}{settings.bodies.map((body) => <option key={body.id} value={body.id}>{body.name}</option>)}</select>)}
        {field('枚数', <input type="number" min="1" value={draft.quantity} onChange={(e) => update('quantity', e.target.value)} />)}
        {field('色数', <input type="number" min="1" value={draft.colors} onChange={(e) => update('colors', e.target.value)} />)}
        {field('プリント箇所数', <input type="number" min="1" value={draft.locations} onChange={(e) => update('locations', e.target.value)} />)}
        {field('版数', <input type="number" min="1" value={draft.plates} onChange={(e) => update('plates', e.target.value)} />)}
        {field('プリント単価の段階', <select value={draft.printTierFrom ?? ''} onChange={(e) => updatePrintTier(e.target.value)}><option value="">枚数から自動選択</option>{settings.printTiers.map((tier) => <option key={tier.from} value={tier.from}>{tier.from}枚から · {yen(tier.yen)}</option>)}</select>)}
        {field('プリント単価（円）', <input type="number" min="0" placeholder="空欄なら段階表から自動計算" value={draft.printUnitYen ?? ''} onChange={(e) => update('printUnitYen', e.target.value)} />)}
        {selectedBody && <div className="estimate-body-summary"><div className="summary-row"><span>ボディ仕入れ単価</span><b>{yen(selectedBody.costYen)}</b></div><div className="summary-row"><span>ボディ販売単価</span><b>{yen(selectedBody.saleYen)}</b></div>{selectedBody.memo && <small className="cell-sub">{selectedBody.memo}</small>}</div>}
      </div></section>
    </aside><div className="estimate-main">
      <section className="panel"><p className="eyebrow">SALES</p><h2>売上</h2>{result ? <>{moneyRow('ボディ売上', result.sales.body)}{moneyRow('製版代', result.sales.plate)}{moneyRow('プリント単価', result.sales.printUnitYen)}{moneyRow('プリント代', result.sales.print)}{moneyRow('売上合計', result.sales.total, true)}</> : <p className="muted">注文内容とボディを入力してください。</p>}</section>
      {result && <><section className="panel"><p className="eyebrow">COST</p><h2>原価</h2><p className="muted">ミスで刷り直す枚数: {result.reprints}枚</p>{moneyRow('ボディ仕入れ', result.costs.body)}{result.costs.materials.map((material, i) => <div key={i}>{moneyRow(material.name, material.yen)}</div>)}{savedMatchesInput && !edited && result.costs.extraLines?.map((line, i) => <div key={i}>{moneyRow(line.name, line.amountYen)}</div>)}{moneyRow('原価合計', result.costs.total, true)}</section>
        <section className="panel"><p className="eyebrow">GROSS PROFIT</p><h2>粗利</h2>{moneyRow('粗利', result.grossProfit, true)}<div className="summary-row"><span>粗利率</span><b>{(result.grossMargin * 100).toFixed(1)}%</b></div>{moneyRow('1枚あたり粗利', result.grossProfitPerItem)}{moneyRow('うちミスで失った額', result.mistakeLossYen)}</section>
        <section className="panel"><p className="eyebrow">WORK & TARGET</p><h2>作業時間・目標判定</h2>{[['製版', result.work.plateMinutes], ['サイズ調整', result.work.adjustmentMinutes], ['プリント', result.work.printMinutes], ['プレス〜検品〜梱包', result.work.pressMinutes]].map(([label, minutes]) => <div className="summary-row" key={label}><span>{label}</span><b>{formatWorkMinutes(minutes, timeMode)}</b></div>)}<div className="summary-row soft-highlight"><span>作業人数</span><b>{hasRecordedWorkers ? `${recordedWorkers} 人` : '未入力'}</b></div><div className="summary-row soft-highlight"><span>生産にかかる時間</span><b>{formatWorkMinutes(result.work.productionHours * 60, timeMode)}</b></div><div className="summary-row soft-highlight"><span>のべ作業時間(人時)</span><b>{hasRecordedWorkers ? `${result.work.personHours.toFixed(2)} 人時` : '—'}</b></div>{hasRecordedWorkers && moneyRow('1人1時間あたりの粗利', result.hourlyProfit, true)}{moneyRow('必要な粗利', result.target.requiredProfitYen)}{moneyRow('必要な売上', result.target.requiredSalesYen)}{moneyRow('1枚あたり必要な価格', result.target.requiredUnitYen)}{moneyRow('今の見積（1枚あたり）', result.target.currentUnitYen)}{moneyRow('1枚あたりの不足額', result.target.shortfallPerItemYen, true)}</section></>}
    </div><aside className="estimate-right"><section className="panel"><p className="eyebrow">MATERIALS</p><h2>入力した材料</h2>{(draft.materials || settings.materials).length ? (draft.materials || settings.materials).map((material, i) => <div className="estimate-material-summary" key={i}><div className="summary-row"><span>{material.name}</span><b>{yen(material.unitYen)}</b></div><small className="cell-sub">{material.formula}{material.memo ? ` · ${material.memo}` : ''}</small></div>) : <p className="muted">材料は登録されていません。</p>}<button className="text-link" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>注文内容と材料を編集 →</button></section>
      <section className="panel"><p className="eyebrow">TIME & STAFF</p><h2>作業時間・人員</h2><p className="muted">タイマー完了時に計測した時間と人数が反映されます。手入力でも変更できます。制作実績の記録には全工程の時間と人数が必要です。</p><div className="time-mode-switch" role="group" aria-label="作業時間の表示形式"><span>表示形式</span><button type="button" className={timeMode === 'minutes' ? 'selected' : ''} aria-pressed={timeMode === 'minutes'} onClick={() => setTimeMode('minutes')}>分</button><button type="button" className={timeMode === 'hours' ? 'selected' : ''} aria-pressed={timeMode === 'hours'} onClick={() => setTimeMode('hours')}>時・分</button></div><div id="record-workers">{field('作業スタッフ人数（職員を除く） *', <input type="number" min="1" max="6" step="1" required aria-invalid={showRecordErrors && !validWorkers} value={draft.workers ?? ''} onChange={(e) => update('workers', e.target.value)} />)}{showRecordErrors && !validWorkers && <p className="error-text" role="alert">作業人数を1〜6人で入力してください。</p>}</div>{timeField('plateMinutes', '製版')}{phases.map(([, key, label]) => timeField(key, label))}{showRecordErrors && validWorkers && missingTimes.length === 0 && !recordSaved && <p className="error-text" role="alert">入力内容の自動保存が完了してから記録してください。</p>}</section>
      <section className="panel"><p className="eyebrow">PERFORMANCE</p><h2>制作実績</h2><p className="muted">この注文の作業記録: {recordedSessions.length}件</p><button className="text-link" onClick={() => onNavigate(`/records?order=${order.id}`)}>制作実績を見る →</button></section>
    </aside></div><div className="estimate-target" aria-label="時給の目標と見積結果"><div className="estimate-target-inner"><div className="estimate-target-metric"><small>目標時給</small><strong>{yen(settings.targetHourlyYen)} / 人時</strong></div>{hasRecordedWorkers && <div className="estimate-target-metric"><small>1人1時間あたりの粗利</small><strong>{result ? yen(result.hourlyProfit) : '—'} / 人時</strong></div>}{hasRecordedWorkers && result && !activeSession && <span className={`estimate-target-status ${result.target.met ? 'met' : 'unmet'}`} role="status">{result.target.met ? '目標時給を達成' : '目標時給に未達'}</span>}</div></div></>;
}
