// Lightweight in-memory stale-while-revalidate cache for instant navigation & previews
const store = new Map();

export function getCached(key, maxAgeMs = 60000) {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > maxAgeMs) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

export function setCached(key, value) {
  store.set(key, { value, ts: Date.now() });
}

export function invalidateCache(prefix = '') {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
