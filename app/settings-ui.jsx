'use client';

import { useRef, useState } from 'react';
import { notifyError } from '../lib/toast-store.mjs';
import { calculatedBodySaleYen, defaultEstimateSettings, evaluateMaterialFormula } from '../lib/estimate.mjs';
import { catalogActive, catalogCategories, catalogCategory, filterCatalog } from '../lib/catalog.mjs';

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

function CatalogSection({ group, title, items, row, remove, change, changeBodyCost, drag, handleProps }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('active');
  const [editingId, setEditingId] = useState(null);
  const material = group === 'materials';
  const visible = filterCatalog(items, { query, category, status });
  const add = () => {
    const id = crypto.randomUUID();
    change(group, [...items, material ? { id, name: '', category: category === 'all' ? '未分類' : category, active: true, favorite: false, unitYen: 0, formula: '単価 * 枚数', memo: '' } : { id, name: '', category: category === 'all' ? '未分類' : category, active: true, favorite: false, costYen: '', saleYen: '', memo: '' }]);
    setStatus('all'); setQuery(''); setEditingId(id);
  };
  return <section className="panel catalog-section">
    <div className="section-head"><h2>{title} <small>{items.length}件</small></h2><button type="button" className="button" onClick={add}>＋ {material ? '材料' : 'ボディ'}を追加</button></div>
    {!material && <p className="muted">定番ボディはスプレッドシートの売値（参考上代×0.7）を使用し、仕入れ単価を変更した場合は仕入れ単価 × 2 で自動計算します。</p>}
    {material && <p className="muted">計算式に使える値: 単価、枚数、刷り直し枚数、色数、箇所数、版数。四則演算と括弧を入力できます。</p>}
    <div className="catalog-filters"><input aria-label={`${title}を検索`} placeholder="名前・品番・メモで検索" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label={`${title}の分類`} value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">すべての分類</option>{catalogCategories(items).map((entry) => <option key={entry} value={entry}>{entry}</option>)}</select><select aria-label={`${title}の表示状態`} value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">使用中</option><option value="inactive">非表示</option><option value="all">すべて</option></select><span>{visible.length}件を表示</span></div>
    <div className="catalog-list">{visible.map((item) => {
      const index = items.findIndex((entry) => entry.id === item.id);
      const editing = editingId === item.id;
      return <SortableSetting key={item.id} group={group} index={index} label={item.name || '新しい候補'} className="catalog-row" drag={drag} handleProps={handleProps}>
        <div className="catalog-row-main"><button type="button" className="catalog-row-name" aria-expanded={editing} onClick={() => setEditingId(editing ? null : item.id)}><span>{editing ? '▾' : '▸'} {item.name || '新しい候補'}</span><small>{catalogCategory(item)}{item.favorite ? ' · ★ よく使う' : ''}{!catalogActive(item) ? ' · 非表示' : ''}</small></button><span className="catalog-row-price">{Number(material ? item.unitYen : item.costYen).toLocaleString('ja-JP')}円</span><span className="catalog-row-description">{material ? item.formula : item.memo || '—'}</span></div>
        {editing && <div className="catalog-row-editor">
          {field(material ? '材料名' : 'ボディ名', <input value={item.name} onChange={(event) => row(group, index, { name: event.target.value })} />)}
          {field('分類', <input list={`${group}-categories`} value={item.category || ''} placeholder="例: Tシャツ" onChange={(event) => row(group, index, { category: event.target.value })} />)}
          {field(material ? '単価（円）' : '仕入れ単価（円）', <input type="number" min="0" value={material ? item.unitYen : item.costYen} onChange={(event) => material ? row(group, index, { unitYen: event.target.value }) : changeBodyCost(index, event.target.value)} />)}
          {!material && field('販売単価（円）', <input type="number" min="0" value={item.saleYen} onChange={(event) => row(group, index, { saleYen: event.target.value })} />)}
          {material && field('計算式', <input value={item.formula} onChange={(event) => row(group, index, { formula: event.target.value })} />)}
          {field('メモ', <input value={item.memo || ''} onChange={(event) => row(group, index, { memo: event.target.value })} />)}
          <label className="catalog-check"><input type="checkbox" checked={catalogActive(item)} onChange={(event) => row(group, index, { active: event.target.checked })} />候補に表示する</label>
          <label className="catalog-check"><input type="checkbox" checked={Boolean(item.favorite)} onChange={(event) => row(group, index, { favorite: event.target.checked })} />よく使う候補</label>
          <button type="button" className="button catalog-delete" onClick={() => { if (window.confirm(`${item.name || 'この候補'}を削除しますか？`)) { remove(group, index); setEditingId(null); } }}>削除</button>
        </div>}
      </SortableSetting>;
    })}</div>
    {!visible.length && <p className="empty">条件に合う候補がありません。</p>}
    <datalist id={`${group}-categories`}>{catalogCategories(items).map((entry) => <option key={entry} value={entry} />)}</datalist>
  </section>;
}

export function EstimateSettings({ state, onSend }) {
  const [draft, setDraft] = useState(() => {
    const settings = structuredClone(state.estimateSettings || defaultEstimateSettings());
    return {
      ...settings,
      bodies: settings.bodies.map((body) => ({
        ...body,
        saleYen: body.saleYen === '' || body.saleYen == null ? bodySale(body.costYen) : body.saleYen,
      })),
    };
  });
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(null);
  const [reordered, setReordered] = useState(false);
  const [catalogTab, setCatalogTab] = useState('bodies');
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
    } catch (e) { setError(e.message); notifyError(e.message); }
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
    <div className="catalog-tabs" role="tablist" aria-label="候補の種類"><button type="button" role="tab" aria-selected={catalogTab === 'bodies'} className={catalogTab === 'bodies' ? 'active' : ''} onClick={() => setCatalogTab('bodies')}>ボディ ({draft.bodies.length})</button><button type="button" role="tab" aria-selected={catalogTab === 'materials'} className={catalogTab === 'materials' ? 'active' : ''} onClick={() => setCatalogTab('materials')}>材料 ({draft.materials.length})</button></div>
    {catalogTab === 'bodies' ? <CatalogSection key="bodies" group="bodies" title="よく使うボディ" items={draft.bodies} row={row} remove={remove} change={change} changeBodyCost={changeBodyCost} drag={drag} handleProps={handleProps} /> : <CatalogSection key="materials" group="materials" title="材料費と計算式" items={draft.materials} row={row} remove={remove} change={change} changeBodyCost={changeBodyCost} drag={drag} handleProps={handleProps} />}
    <button className="button primary" onClick={save}>設定を保存</button></>;
}
