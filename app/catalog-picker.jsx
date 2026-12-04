'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { bodyFilterFacets, catalogCategories, catalogCategory, pickerCatalog } from '../lib/catalog.mjs';

export function CatalogPicker({ items, value, onChoose, label, storageKey, emptyLabel = '自由入力', filterMode = 'category' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [model, setModel] = useState('all');
  const [color, setColor] = useState('all');
  const [size, setSize] = useState('all');
  const [recentIds, setRecentIds] = useState(() => {
    try {
      const saved = typeof window === 'undefined' ? [] : JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string').slice(0, 5) : [];
    } catch { return []; }
  });
  const root = useRef(null);
  const selected = items.find((item) => item.id === value);
  useEffect(() => {
    const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const isBodyMode = filterMode === 'body';
  const facets = useMemo(() => (isBodyMode ? bodyFilterFacets(items, { selectedId: value }) : null), [isBodyMode, items, value]);
  const options = useMemo(() => {
    if (isBodyMode) return pickerCatalog(items, query, recentIds, value, { model, color, size });
    return pickerCatalog(items, query, recentIds, value).filter((item) => category === 'all' || catalogCategory(item) === category);
  }, [isBodyMode, items, query, recentIds, value, category, model, color, size]);
  const hasFacetFilter = isBodyMode && (model !== 'all' || color !== 'all' || size !== 'all');
  const resetFacets = () => { setModel('all'); setColor('all'); setSize('all'); };
  const choose = (id) => {
    onChoose(id);
    if (id) {
      const next = [id, ...recentIds.filter((entry) => entry !== id)].slice(0, 5);
      setRecentIds(next);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Browser storage is optional. */ }
    }
    setOpen(false);
    setQuery('');
  };
  return <div className="catalog-picker" ref={root}>
    <button type="button" className="catalog-picker-trigger" aria-label={label} aria-expanded={open} onClick={() => setOpen((current) => !current)}>{selected?.name || emptyLabel}<span aria-hidden="true">⌄</span></button>
    {open && <div className="catalog-picker-menu">
      <input autoFocus aria-label={`${label}を検索`} placeholder="品番・名前で検索" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); if (event.key === 'Enter' && options.length === 1) { event.preventDefault(); choose(options[0].id); } }} />
      {isBodyMode ? <div className="catalog-picker-facets">
        <select aria-label={`${label}の品番`} value={model} onChange={(event) => setModel(event.target.value)}>
          <option value="all">すべての品番</option>
          {facets.models.map((entry) => <option key={entry.value} value={entry.value}>{entry.value}（{entry.count}）</option>)}
        </select>
        <select aria-label={`${label}のカラー`} value={color} onChange={(event) => setColor(event.target.value)}>
          <option value="all">すべてのカラー</option>
          {facets.colors.map((entry) => <option key={entry.value} value={entry.value}>{entry.value}（{entry.count}）</option>)}
        </select>
        <select aria-label={`${label}のサイズ`} value={size} onChange={(event) => setSize(event.target.value)}>
          <option value="all">すべてのサイズ</option>
          {facets.sizes.map((entry) => <option key={entry.value} value={entry.value}>{entry.value}（{entry.count}）</option>)}
        </select>
        {hasFacetFilter && <button type="button" className="catalog-picker-reset" onClick={resetFacets}>絞り込みをクリア（{options.length}件）</button>}
      </div> : <select aria-label={`${label}の分類`} value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">すべての分類</option>{catalogCategories(items).map((name) => <option key={name} value={name}>{name}</option>)}</select>}
      <div className="catalog-picker-options" role="listbox" aria-label={label}>
        <button type="button" role="option" aria-selected={!value} onClick={() => choose('')}>{emptyLabel}</button>
        {options.map((item) => <button type="button" role="option" aria-selected={item.id === value} key={item.id} onClick={() => choose(item.id)}><strong>{item.name}</strong><small>{[catalogCategory(item), item.favorite ? '★ よく使う' : '', recentIds.includes(item.id) ? '最近使用' : '', item.active === false ? '非表示' : ''].filter(Boolean).join(' · ')}</small></button>)}
        {!options.length && <p className="muted">一致する候補がありません。</p>}
      </div>
    </div>}
  </div>;
}
