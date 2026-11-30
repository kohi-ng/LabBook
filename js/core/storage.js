import { STORAGE_PREFIX } from "../config/constants.js";

let memory = new Map();

function prefixedKey(key) {
  return key.startsWith(STORAGE_PREFIX) ? key : STORAGE_PREFIX + key;
}

export function get(key, fallback = null) {
  const fullKey = prefixedKey(key);
  try {
    const raw = globalThis.localStorage?.getItem(fullKey);
    if (raw === null) return memory.has(fullKey) ? memory.get(fullKey) : fallback;
    return JSON.parse(raw);
  } catch {
    return memory.has(fullKey) ? memory.get(fullKey) : fallback;
  }
}

export function set(key, value) {
  const fullKey = prefixedKey(key);
  memory.set(fullKey, value);
  try {
    globalThis.localStorage?.setItem(fullKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key) {
  const fullKey = prefixedKey(key);
  memory.delete(fullKey);
  try {
    globalThis.localStorage?.removeItem(fullKey);
  } catch {}
}

export function keys() {
  const result = new Set();
  try {
    for (let i = 0; i < globalThis.localStorage?.length; i++) {
      const key = globalThis.localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) result.add(key);
    }
  } catch {}
  for (const key of memory.keys()) {
    if (key.startsWith(STORAGE_PREFIX)) result.add(key);
  }
  return [...result];
}
