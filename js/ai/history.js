// Lưu và đọc lịch sử chat AI theo từng bài thí nghiệm (tối đa 50 tin nhắn chữ, KHÔNG lưu tệp đính kèm).
const PREFIX = "labmana_ai_history_v2_";
export const MAX_SAVED_MESSAGES = 50;

function keyFor(scopeId) {
  const safe = String(scopeId || "general").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return PREFIX + (safe || "general");
}

export function readHistory(scopeId = "general") {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(scopeId)) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((m) => m && (m.role === "user" || m.role === "model") && typeof m.text === "string")
      .slice(-MAX_SAVED_MESSAGES)
      .map((m) => ({
        role: m.role,
        text: m.text,
        ...(m.note ? { note: String(m.note) } : {}),
        ...(Array.isArray(m.attachmentNames) && m.attachmentNames.length
          ? { attachmentNames: m.attachmentNames.map(String) }
          : {})
      }));
  } catch {
    return [];
  }
}

export function saveHistory(scopeId, messages) {
  const sanitized = (messages || [])
    .filter((m) => m && !m.error && !m.failed && typeof m.text === "string" && m.text.trim())
    .slice(-MAX_SAVED_MESSAGES)
    .map((m) => ({
      role: m.role === "assistant" ? "model" : m.role,
      text: m.text,
      ...(m.note ? { note: m.note } : {}),
      ...(Array.isArray(m.attachmentNames) && m.attachmentNames.length
        ? { attachmentNames: m.attachmentNames }
        : {})
    }));
  try {
    localStorage.setItem(keyFor(scopeId), JSON.stringify(sanitized));
  } catch { /* storage unavailable */ }
}

export function clearHistory(scopeId = "general") {
  try { localStorage.removeItem(keyFor(scopeId)); } catch { /* ignore */ }
}

export function clearAllHistory() {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}
