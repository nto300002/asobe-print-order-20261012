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

export function parseBodyName(name) {
  const parts = String(name || '').split(/[\/／]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 3) return { model: '', color: '', size: '' };
  return {
    model: parts[0],
    color: parts[1],
    size: parts.slice(2).join(' / '),
  };
}

export function bodyFilterFacets(items, { includeInactive = false, selectedId = '' } = {}) {
  const counts = { model: new Map(), color: new Map(), size: new Map() };
  for (const item of items) {
    if (!includeInactive && !catalogActive(item) && item.id !== selectedId) continue;
    const { model, color, size } = parseBodyName(item?.name);
    if (model) counts.model.set(model, (counts.model.get(model) || 0) + 1);
    if (color) counts.color.set(color, (counts.color.get(color) || 0) + 1);
    if (size) counts.size.set(size, (counts.size.get(size) || 0) + 1);
  }
  const sortByCountDesc = (map) => [...map.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ja'))
    .map(([value, count]) => ({ value, count }));
  return {
    models: sortByCountDesc(counts.model),
    colors: sortByCountDesc(counts.color),
    sizes: sortByCountDesc(counts.size),
  };
}

export function filterBodyFacets(items, { model = 'all', color = 'all', size = 'all' } = {}) {
  if (model === 'all' && color === 'all' && size === 'all') return items;
  return items.filter((item) => {
    const parsed = parseBodyName(item?.name);
    if (model !== 'all' && parsed.model !== model) return false;
    if (color !== 'all' && parsed.color !== color) return false;
    if (size !== 'all' && parsed.size !== size) return false;
    return true;
  });
}

export function pickerCatalog(items, query, recentIds = [], selectedId = '', facets = null) {
  const filtered = filterCatalog(items, { query, status: 'all' }).filter((item) => catalogActive(item) || item.id === selectedId);
  const narrowed = facets ? filterBodyFacets(filtered, facets) : filtered;
  const recent = new Map(recentIds.map((id, index) => [id, index]));
  return narrowed.sort((a, b) => {
    const rank = (item) => item.id === selectedId ? -2 : recent.has(item.id) ? recent.get(item.id) : item.favorite ? 100 : 1000;
    return rank(a) - rank(b);
  });
}
