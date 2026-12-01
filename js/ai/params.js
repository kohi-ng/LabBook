// Tham số mặc định theo từng dòng mô hình + tinh chỉnh người dùng (localStorage).
import { DEFAULT_MODEL_ID, isValidModelId } from "./models.js";

const LS_SETTINGS = "labmana_ai_settings_v2";
const LS_TUNING = "labmana_ai_tuning_v2";

export const THINKING_LEVELS = Object.freeze([
  ["", "Tự động"],
  ["LOW", "Thấp"],
  ["MEDIUM", "Trung bình"],
  ["HIGH", "Cao"]
]);
export const OUTPUT_CHOICES = Object.freeze([4096, 8192, 16384, 32768]);
export const MEMORY_CHOICES = Object.freeze([1, 3, 5, 10]);

/**
 * Mặc định theo từng dòng mô hình.
 * Quy tắc: khi dùng thinkingBudget, maxOutputTokens luôn >= thinkingBudget + 2000 để không bị cắt cụt.
 */
export const MODEL_DEFAULTS = Object.freeze({
  "gemini-4-hydrogen":     { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: null },
  "gemini-4-neon":         { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: null },
  "gemini-4-carbon":       { maxOutputTokens: 16384, thinkingLevel: "", thinkingBudget: null },
  "gemini-4-argon":        { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: null },
  "gemini-3.8-flash":      { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: 512 },
  "gemini-3.5-flash-lite": { maxOutputTokens: 4096, thinkingLevel: "", thinkingBudget: 128 },
  "gemini-3.7-flash":      { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: 256 },
  "gemini-3.5-flash":      { maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: 256 },
  "gemini-3.1-flash-lite": { maxOutputTokens: 4096, thinkingLevel: "", thinkingBudget: 128 },
  "gemini-3.1-pro-preview":{ maxOutputTokens: 8192, thinkingLevel: "", thinkingBudget: 512 }
});

export const DEFAULT_SETTINGS = Object.freeze({
  modelId: DEFAULT_MODEL_ID,
  customModelId: "",
  thinkingLevel: "",
  maxOutputTokens: 8192,
  memoryTurns: 5,
  includeContext: true
});

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function enforceTokenMargin(maxOutputTokens, thinkingBudget) {
  const out = clamp(Math.round(Number(maxOutputTokens) || 8192), 256, 65536);
  if (thinkingBudget == null || thinkingBudget <= 0) return out;
  return Math.max(out, Math.round(thinkingBudget) + 2000);
}

export function baseParamsFor(modelId) {
  const d = MODEL_DEFAULTS[modelId];
  return {
    maxOutputTokens: d ? d.maxOutputTokens : DEFAULT_SETTINGS.maxOutputTokens,
    thinkingLevel: d ? d.thinkingLevel : "",
    thinkingBudget: d ? d.thinkingBudget : null,
    memoryTurns: DEFAULT_SETTINGS.memoryTurns
  };
}

export function readSettings() {
  try {
    const saved = JSON.parse(lsGet(LS_SETTINGS) || "{}");
    const validThinking = THINKING_LEVELS.map(([v]) => v);
    const customModelId = isValidModelId(saved.customModelId) ? saved.customModelId.trim() : "";
    const modelId = isValidModelId(saved.modelId) ? saved.modelId.trim() : DEFAULT_SETTINGS.modelId;
    return {
      modelId,
      customModelId,
      thinkingLevel: validThinking.includes(saved.thinkingLevel) ? saved.thinkingLevel : DEFAULT_SETTINGS.thinkingLevel,
      maxOutputTokens: OUTPUT_CHOICES.includes(Number(saved.maxOutputTokens)) ? Number(saved.maxOutputTokens) : DEFAULT_SETTINGS.maxOutputTokens,
      memoryTurns: MEMORY_CHOICES.includes(Number(saved.memoryTurns)) ? Number(saved.memoryTurns) : DEFAULT_SETTINGS.memoryTurns,
      includeContext: typeof saved.includeContext === "boolean" ? saved.includeContext : DEFAULT_SETTINGS.includeContext
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(patch) {
  const next = { ...readSettings(), ...patch };
  lsSet(LS_SETTINGS, JSON.stringify(next));
  return next;
}

export function readModelTuning() {
  try {
    const raw = JSON.parse(lsGet(LS_TUNING) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function paramsFor(modelId, settingsOverride = null) {
  const settings = settingsOverride || readSettings();
  const base = baseParamsFor(modelId);
  const perModel = readModelTuning()[modelId] || {};
  const thinkingLevel = perModel.thinkingLevel ?? settings.thinkingLevel ?? base.thinkingLevel;
  const thinkingBudget = perModel.thinkingBudget !== undefined ? perModel.thinkingBudget : base.thinkingBudget;
  const rawMax = perModel.maxOutputTokens ?? settings.maxOutputTokens ?? base.maxOutputTokens;
  return {
    maxOutputTokens: enforceTokenMargin(rawMax, thinkingBudget),
    thinkingLevel,
    thinkingBudget,
    memoryTurns: MEMORY_CHOICES.includes(Number(settings.memoryTurns)) ? Number(settings.memoryTurns) : DEFAULT_SETTINGS.memoryTurns
  };
}

export function setModelTuning(modelId, patch) {
  const all = readModelTuning();
  all[modelId] = { ...(all[modelId] || {}), ...patch };
  lsSet(LS_TUNING, JSON.stringify(all));
  return all[modelId];
}

export function resetModelTuning(modelId = null) {
  if (!modelId) {
    lsSet(LS_TUNING, "{}");
    return;
  }
  const all = readModelTuning();
  delete all[modelId];
  lsSet(LS_TUNING, JSON.stringify(all));
}
