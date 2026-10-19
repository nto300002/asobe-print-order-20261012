export const catalogCategory = (item) => String(item?.category || '').trim() || '未分類';
export const catalogActive = (item) => item?.active !== false;

export function catalogCategories(items) {
  return [...new Set(items.map(catalogCategory))].sort((a, b) => a.localeCompare(b, 'ja'));
}

export function filterCatalog(items, { query = '', category = 'all', status = 'active' } = {}) {
  const words = String(query).normalize('NFKC').trim().toLocaleLowerCase('ja').split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (status === 'active' && !catalogActive(item)) return false;
    if (status === 'inactive' && catalogActive(item)) return false;
    if (category !== 'all' && catalogCategory(item) !== category) return false;
    const haystack = [item.name, item.category, item.memo].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase('ja');
    return words.every((word) => haystack.includes(word));
  });
}

export function pickerCatalog(items, query, recentIds = [], selectedId = '') {
  const filtered = filterCatalog(items, { query, status: 'all' }).filter((item) => catalogActive(item) || item.id === selectedId);
  const recent = new Map(recentIds.map((id, index) => [id, index]));
  return filtered.sort((a, b) => {
    const rank = (item) => item.id === selectedId ? -2 : recent.has(item.id) ? recent.get(item.id) : item.favorite ? 100 : 1000;
    return rank(a) - rank(b);
  });
}
