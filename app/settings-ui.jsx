'use client';

import { useRef, useState } from 'react';
import { calculatedBodySaleYen, defaultEstimateSettings, evaluateMaterialFormula } from '../lib/estimate.mjs';

const number = (value) => Number(value) || 0;
const bodySale = (costYen) => costYen !== '' && costYen != null && Number.isSafeInteger(Number(costYen)) && Number(costYen) >= 0
  ? calculatedBodySaleYen(costYen) : '';
const field = (label, child) => <label className="estimate-field"><span>{label}</span>{child}</label>;
const BASIC_FIELDS = [
  { key: 'targetHourlyYen', label: '目標時給（円/人時）', min: 0 },
  { key: 'workers', label: '稼働人数（人・最大6人）', min: 1, max: 6 },
  { key: 'mistakeRate', label: 'ミス率（例: 0.05）', min: 0, step: 0.01 },
  { key: 'plateSaleYen', label: '製版代の販売価格（円/版）', min: 0 },
  { key: 'printMinutesPerUnit', label: 'プリント時間（分/色・箇所・枚）', min: 0, step: 0.1 },
  { key: 'pressMinutesPerItem', label: 'プレス〜梱包時間（分/枚）', min: 0, step: 0.1 },
  { key: 'adjustmentMinutes', label: 'サイズ調整時間（分/回）', min: 0, step: 0.1 },
  { key: 'adjustmentEvery', label: 'サイズ調整の間隔（枚）', min: 1 },
];
const orderedBasicKeys = (settings) => {
  const keys = BASIC_FIELDS.map((entry) => entry.key);
  return [...new Set([...(Array.isArray(settings.basicFieldOrder) ? settings.basicFieldOrder : []).filter((key) => keys.includes(key)), ...keys])];
};

function SortableSetting({ group, index, label, className, drag, handleProps, children }) {
  const active = drag?.group === group;
  return <div data-sort-group={group} data-sort-index={index} className={`sortable-setting ${className}${active && drag.source === index ? ' sort-source' : ''}${active && drag.target === index ? ' sort-target' : ''}`}>
    {children}
    <button type="button" className="sort-handle" aria-label={`${label}を並び替え`} title="ドラッグして並び替え（矢印キーでも移動）" {...handleProps(group, index)}>☰</button>
  </div>;
}

export function EstimateSettings({ state, onSend }) {
  const [draft, setDraft] = useState(() => {
    const settings = structuredClone(state.estimateSettings || defaultEstimateSettings());
    return { ...settings, bodies: settings.bodies.map((body) => ({ ...body, saleYen: bodySale(body.costYen) })) };
  });
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(null);
  const [reordered, setReordered] = useState(false);
  const dragRef = useRef(null);
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const row = (key, index, patch) => setDraft((previous) => ({ ...previous, [key]: previous[key].map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const changeBodyCost = (index, costYen) => row('bodies', index, { costYen, saleYen: bodySale(costYen) });
  const remove = (key, index) => change(key, draft[key].filter((_, i) => i !== index));
  const move = (group, from, to) => {
    if (from === to) return;
    setDraft((previous) => {
      const items = group === 'basic' ? orderedBasicKeys(previous) : previous[group];
      if (!Array.isArray(items) || from < 0 || to < 0 || from >= items.length || to >= items.length) return previous;
      const result = [...items];
      result.splice(to, 0, result.splice(from, 1)[0]);
      return { ...previous, [group === 'basic' ? 'basicFieldOrder' : group]: result };
    });
    setReordered(true);
  };
  const resetDrag = (event) => {
    if (event?.currentTarget?.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDrag(null);
  };
  const handleProps = (group, index) => ({
    onPointerDown: (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = { group, source: index, target: index, startX: event.clientX, startY: event.clientY, active: false };
    },
    onPointerMove: (event) => {
      const current = dragRef.current;
      if (!current || current.group !== group || current.source !== index) return;
      if (!current.active && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5) return;
      current.active = true;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-sort-group]');
      if (target?.dataset.sortGroup !== group) return;
      const targetIndex = Number(target.dataset.sortIndex);
      if (current.target !== targetIndex || !drag) {
        current.target = targetIndex;
        setDrag({ group, source: index, target: targetIndex });
      }
    },
    onPointerUp: (event) => {
      const current = dragRef.current;
      if (current?.active && current.group === group && current.source === index) move(group, current.source, current.target);
      resetDrag(event);
    },
    onPointerCancel: resetDrag,
    onKeyDown: (event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const count = group === 'basic' ? BASIC_FIELDS.length : draft[group].length;
      move(group, index, Math.max(0, Math.min(count - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
    },
  });
  const save = async () => {
    try {
      for (const material of draft.materials) evaluateMaterialFormula(material.formula, { 単価: number(material.unitYen), 枚数: 2, 刷り直し枚数: 0, 色数: 1, 箇所数: 1, 版数: 1 });
      const ok = await onSend({ type: 'estimate.settings.save', settings: draft }, { notice: '見積設定を保存しました' });
      if (ok) { setError(''); setReordered(false); }
    } catch (e) { setError(e.message); }
  };
  return <><div className="page-heading"><div><p className="eyebrow">ESTIMATE SETTINGS</p><h1>見積設定</h1><p>料金・材料・作業時間の基準値を登録します。</p></div><button className="button primary" onClick={save}>設定を保存</button></div>
    {error && <p className="error-text" role="alert">{error}</p>}
    {reordered && <p className="estimate-saved" role="status">並び順を変更しました。設定を保存してください。</p>}
    <section className="panel"><h2>目標と基本料金</h2><div className="estimate-input-grid">
      {orderedBasicKeys(draft).map((key, index) => {
        const item = BASIC_FIELDS.find((entry) => entry.key === key);
        return <SortableSetting key={key} group="basic" index={index} label={item.label} className="estimate-basic-item" drag={drag} handleProps={handleProps}>{field(item.label, <input type="number" min={item.min} max={item.max} step={item.step} value={draft[key]} onChange={(event) => change(key, event.target.value)} />)}</SortableSetting>;
      })}
    </div></section>
    <section className="panel"><div className="section-head"><h2>プリント単価</h2><button className="button" onClick={() => change('printTiers', [...draft.printTiers, { from: '', yen: 500 }])}>＋ 段階を追加</button></div><p className="muted">開始枚数1を含め、重複しない枚数で登録してください。並び順は自由に変更できます。</p><div className="estimate-list">{draft.printTiers.map((tier, index) => <SortableSetting key={index} group="printTiers" index={index} label={`${tier.from || '新しい'}枚からのプリント単価`} className="estimate-list-row" drag={drag} handleProps={handleProps}>{field('開始枚数', <input type="number" min="1" value={tier.from} onChange={(event) => row('printTiers', index, { from: event.target.value })} />)}{field('単価（円）', <input type="number" min="0" value={tier.yen} onChange={(event) => row('printTiers', index, { yen: event.target.value })} />)}<button className="button" onClick={() => remove('printTiers', index)}>削除</button></SortableSetting>)}</div></section>
    <section className="panel"><div className="section-head"><h2>よく使うボディ</h2><button className="button" onClick={() => change('bodies', [...draft.bodies, { id: crypto.randomUUID(), name: '', costYen: '', saleYen: '', memo: '' }])}>＋ ボディを追加</button></div><p className="muted">販売単価は仕入れ単価 × 3.5 × 0.7 から自動計算します。各段階で円未満を切り捨てます。</p><div className="estimate-list">{draft.bodies.map((body, index) => <SortableSetting key={body.id} group="bodies" index={index} label={body.name || '新しいボディ'} className="estimate-list-row body-row" drag={drag} handleProps={handleProps}>{field('ボディ名', <input value={body.name} onChange={(event) => row('bodies', index, { name: event.target.value })} />)}{field('仕入れ単価', <input type="number" min="0" step="1" value={body.costYen} onChange={(event) => changeBodyCost(index, event.target.value)} />)}{field('販売単価（自動計算）', <input type="number" min="0" value={body.saleYen} readOnly />)}{field('メモ', <input value={body.memo || ''} onChange={(event) => row('bodies', index, { memo: event.target.value })} />)}<button className="button" onClick={() => remove('bodies', index)}>削除</button></SortableSetting>)}</div></section>
    <section className="panel"><div className="section-head"><h2>材料費と計算式</h2><button className="button" onClick={() => change('materials', [...draft.materials, { id: crypto.randomUUID(), name: '', unitYen: 0, formula: '単価 * 枚数', memo: '' }])}>＋ 材料を追加</button></div><p className="muted">使用できる値: 単価、枚数、刷り直し枚数、色数、箇所数、版数。四則演算と括弧を入力できます。</p><div className="estimate-list">{draft.materials.map((material, index) => <SortableSetting key={material.id} group="materials" index={index} label={material.name || '新しい材料'} className="estimate-list-row material-row" drag={drag} handleProps={handleProps}>{field('材料名', <input value={material.name} onChange={(event) => row('materials', index, { name: event.target.value })} />)}{field('単価（円）', <input type="number" min="0" value={material.unitYen} onChange={(event) => row('materials', index, { unitYen: event.target.value })} />)}{field('計算式', <input value={material.formula} onChange={(event) => row('materials', index, { formula: event.target.value })} />)}{field('メモ', <input value={material.memo || ''} onChange={(event) => row('materials', index, { memo: event.target.value })} />)}<button className="button" onClick={() => remove('materials', index)}>削除</button></SortableSetting>)}</div></section><button className="button primary" onClick={save}>設定を保存</button></>;
}
