'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { catalogCategories, catalogCategory, pickerCatalog } from '../lib/catalog.mjs';

export function CatalogPicker({ items, value, onChoose, label, storageKey, emptyLabel = '自由入力' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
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
  const options = useMemo(() => pickerCatalog(items, query, recentIds, value).filter((item) => category === 'all' || catalogCategory(item) === category), [items, query, recentIds, value, category]);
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
      <select aria-label={`${label}の分類`} value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">すべての分類</option>{catalogCategories(items).map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <div className="catalog-picker-options" role="listbox" aria-label={label}>
        <button type="button" role="option" aria-selected={!value} onClick={() => choose('')}>{emptyLabel}</button>
        {options.map((item) => <button type="button" role="option" aria-selected={item.id === value} key={item.id} onClick={() => choose(item.id)}><strong>{item.name}</strong><small>{[catalogCategory(item), item.favorite ? '★ よく使う' : '', recentIds.includes(item.id) ? '最近使用' : '', item.active === false ? '非表示' : ''].filter(Boolean).join(' · ')}</small></button>)}
        {!options.length && <p className="muted">一致する候補がありません。</p>}
      </div>
    </div>}
  </div>;
}
