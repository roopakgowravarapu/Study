// Lightweight in-memory stale-while-revalidate cache for instant navigation & previews
const store = new Map();
const inFlight = new Map();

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
  } else {
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
      }
    }
  }
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ss_cache_')) {
        const rawKey = k.slice('ss_cache_'.length);
        if (!prefix || rawKey.startsWith(prefix)) {
          keysToRemove.push(k);
        }
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearAllUserCaches() {
  inFlight.clear();
  invalidateCache('');
}

export function dedupeRequest(key, fetcher) {
  if (inFlight.has(key)) {
    return inFlight.get(key);
  }
  const promise = Promise.resolve()
    .then(() => fetcher())
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, promise);
  return promise;
}

export function getLocalCached(key, maxAgeMs = 86400000) {
  const mem = getCached(key, maxAgeMs);
  if (mem !== null) return mem;
  try {
    const raw = localStorage.getItem(`ss_cache_${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts > maxAgeMs) {
      localStorage.removeItem(`ss_cache_${key}`);
      return null;
    }
    store.set(key, parsed);
    return parsed.value;
  } catch {
    return null;
  }
}

export function setLocalCached(key, value) {
  setCached(key, value);
  try {
    localStorage.setItem(`ss_cache_${key}`, JSON.stringify({ value, ts: Date.now() }));
  } catch {
    // Ignore storage quota errors
  }
}
