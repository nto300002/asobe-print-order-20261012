import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogCategories, filterCatalog, pickerCatalog } from '../lib/catalog.mjs';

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
