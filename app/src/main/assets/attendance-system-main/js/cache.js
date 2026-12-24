const CACHE_PREFIX = "attendanceHub:v2:";

export function readCache(key, ttlMs = 300000) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || Date.now() - Number(entry.savedAt || 0) > ttlMs) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return entry.value;
  } catch (error) {
    console.warn("Cache read skipped:", error);
    return null;
  }
}

export function writeCache(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), value }));
  } catch (error) {
    console.warn("Cache write skipped:", error);
  }
}

export function clearCache(key) {
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
  } catch (error) {
    console.warn("Cache clear skipped:", error);
  }
}
