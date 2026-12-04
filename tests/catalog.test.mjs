import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyFilterFacets, catalogCategories, filterBodyFacets, filterCatalog, parseBodyName, pickerCatalog } from '../lib/catalog.mjs';

const items = [
  { id: 'a', name: '5001-01 白 S〜XL', category: 'Tシャツ', active: true },
  { id: 'b', name: '5001-01 カラー XXL', category: 'Tシャツ', favorite: true },
  { id: 'c', name: '旧版 OHP', category: '製版', active: false },
  { id: 'd', name: 'OPP袋', memo: '包装用' },
];

test('既存の分類なし・状態なしの候補も使用中として残る', () => {
  assert.deepEqual(catalogCategories(items), ['Tシャツ', '製版', '未分類']);
  assert.deepEqual(filterCatalog(items, { status: 'active' }).map((item) => item.id), ['a', 'b', 'd']);
  assert.deepEqual(filterCatalog(items, { status: 'inactive' }).map((item) => item.id), ['c']);
});

test('品番、分類、メモで検索できる', () => {
  assert.deepEqual(filterCatalog(items, { query: '5001 カラー' }).map((item) => item.id), ['b']);
  assert.deepEqual(filterCatalog(items, { query: '包装' }).map((item) => item.id), ['d']);
  assert.deepEqual(filterCatalog(items, { category: 'Tシャツ' }).map((item) => item.id), ['a', 'b']);
});

test('候補選択は選択中、最近使用、よく使う順で、非表示候補は選択中だけ表示する', () => {
  assert.deepEqual(pickerCatalog(items, '', ['a']).map((item) => item.id), ['a', 'b', 'd']);
  assert.deepEqual(pickerCatalog(items, '', ['a'], 'c').map((item) => item.id), ['c', 'a', 'b', 'd']);
});

test('ボディ名を品番・カラー・サイズに分解し、多い順のプルダウン候補と複合絞り込みができる', () => {
  const bodies = [
    { id: '1', name: '5001-01 / ホワイト / S〜XL' },
    { id: '2', name: '5001-01 / カラー / S〜XL' },
    { id: '3', name: '5001-01 / カラー / XXL' },
    { id: '4', name: '5900-01 / ホワイト・カラー / S〜XL' },
    { id: '5', name: '5900-01 / ホワイト・カラー / XXL' },
    { id: '6', name: '5044-01 / ホワイト・カラー / XXL' },
    { id: '7', name: '持ち込み（ボディなし）' },
  ];
  assert.deepEqual(parseBodyName('5001-01 / カラー / S〜XL'), { model: '5001-01', color: 'カラー', size: 'S〜XL' });
  assert.deepEqual(parseBodyName('持ち込み（ボディなし）'), { model: '', color: '', size: '' });

  const facets = bodyFilterFacets(bodies);
  assert.deepEqual(facets.models, [
    { value: '5001-01', count: 3 },
    { value: '5900-01', count: 2 },
    { value: '5044-01', count: 1 },
  ]);
  assert.deepEqual(facets.colors, [
    { value: 'ホワイト・カラー', count: 3 },
    { value: 'カラー', count: 2 },
    { value: 'ホワイト', count: 1 },
  ]);
  assert.deepEqual(facets.sizes, [
    { value: 'S〜XL', count: 3 },
    { value: 'XXL', count: 3 },
  ]);

  assert.deepEqual(filterBodyFacets(bodies, { model: '5001-01', color: 'カラー' }).map((b) => b.id), ['2', '3']);
  assert.deepEqual(filterBodyFacets(bodies, { model: '5001-01', color: 'カラー', size: 'XXL' }).map((b) => b.id), ['3']);
  assert.deepEqual(pickerCatalog(bodies, '5001', [], '', { color: 'カラー', size: 'S〜XL' }).map((b) => b.id), ['2']);
});
