// Cấu hình AI của LabBook: hỗ trợ 2 provider ("gemini-direct" mặc định và "firebase-ai-logic").
import { db, ready, isConfigured as isFirebaseAppConfigured, firebaseConfig } from "../firebase.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { DEFAULT_MODEL_ID } from "./models.js";

const LS_PROVIDER = "labmana_ai_provider";
const LS_DIRECT_CFG = "labmana_gemini_config";
const LS_RECAPTCHA_KEY = "labmana_ai_recaptcha_site_key";

export const PROVIDERS = Object.freeze({
  DIRECT: "gemini-direct",
  FIREBASE_AI_LOGIC: "firebase-ai-logic"
});

let cachedDirect = null;
let directPromise = null;

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
function lsDel(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

export function getProvider() {
  const saved = lsGet(LS_PROVIDER);
  return saved === PROVIDERS.FIREBASE_AI_LOGIC ? PROVIDERS.FIREBASE_AI_LOGIC : PROVIDERS.DIRECT;
}

export function setProvider(provider) {
  const valid = provider === PROVIDERS.FIREBASE_AI_LOGIC ? PROVIDERS.FIREBASE_AI_LOGIC : PROVIDERS.DIRECT;
  lsSet(LS_PROVIDER, valid);
  return valid;
}

export function getRecaptchaSiteKey() {
  return (lsGet(LS_RECAPTCHA_KEY) || "").trim();
}

export function setRecaptchaSiteKey(key) {
  const val = String(key || "").trim();
  if (val) lsSet(LS_RECAPTCHA_KEY, val);
  else lsDel(LS_RECAPTCHA_KEY);
  return val;
}

export function readDirectCache() {
  if (cachedDirect?.apiKey) return cachedDirect;
  try {
    const c = JSON.parse(lsGet(LS_DIRECT_CFG) || "null");
    if (c && typeof c.apiKey === "string" && c.apiKey.trim()) {
      cachedDirect = c;
      return c;
    }
  } catch { /* ignore */ }
  return null;
}

export function clearDirectCache() {
  cachedDirect = null;
  lsDel(LS_DIRECT_CFG);
}

/** Đọc cấu hình config/gemini trên Firestore (dùng cho provider gemini-direct). */
export async function loadDirectConfig(force = false) {
  if (!force) {
    const cached = readDirectCache();
    if (cached) return cached;
  }
  if (directPromise) return directPromise;
  directPromise = (async () => {
    if (!isFirebaseAppConfigured) {
      const err = new Error("Chưa cấu hình Firebase.");
      err.code = "ai/config-incomplete";
      throw err;
    }
    await ready;
    const snap = await getDoc(doc(db, "config", "gemini"));
    if (!snap.exists()) {
      const err = new Error("Chưa có tài liệu config/gemini trên Firestore.");
      err.code = "ai/config-incomplete";
      throw err;
    }
    const d = snap.data() || {};
    if (!d.apiKey || /^(YOUR_|REPLACE_WITH|<)/i.test(String(d.apiKey))) {
      const err = new Error("config/gemini chưa có apiKey hợp lệ.");
      err.code = "ai/config-incomplete";
      throw err;
    }
    const models = Array.isArray(d.models) && d.models.length ? d.models.map(String) : [String(d.activeModel || DEFAULT_MODEL_ID)];
    cachedDirect = {
      apiKey: String(d.apiKey).trim(),
      activeModel: String(d.activeModel || models[0] || DEFAULT_MODEL_ID),
      models
    };
    lsSet(LS_DIRECT_CFG, JSON.stringify(cachedDirect));
    return cachedDirect;
  })();
  try {
    return await directPromise;
  } finally {
    directPromise = null;
  }
}

export function isFirebaseAiLogicConfigured() {
  const key = getRecaptchaSiteKey();
  return isFirebaseAppConfigured && key.length > 0 && !/^(YOUR_|REPLACE_WITH|<)/i.test(key);
}

export function isAiConfigured() {
  const provider = getProvider();
  if (provider === PROVIDERS.FIREBASE_AI_LOGIC) return isFirebaseAiLogicConfigured();
  return Boolean(readDirectCache()?.apiKey || isFirebaseAppConfigured);
}

export function getFirebaseAiConfig() {
  return {
    firebase: firebaseConfig,
    recaptchaSiteKey: getRecaptchaSiteKey()
  };
}
