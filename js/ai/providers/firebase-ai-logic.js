// Provider "firebase-ai-logic": nạp động Firebase JS SDK 13.3.0 + App Check + AgentPlatformBackend.
// Dùng secondary app độc lập để không xung đột với Firestore/Auth 10.12.2 hiện có của LabBook.
import { getFirebaseAiConfig, isFirebaseAiLogicConfigured } from "../config.js";

export const SDK_VERSION = "13.3.0";
const SDK_BASE = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;
const SECONDARY_APP_NAME = "labmana-ai-logic";

let aiInstancePromise = null;

async function getAiInstance() {
  if (!isFirebaseAiLogicConfigured()) {
    const err = new Error("ai/config-incomplete");
    err.code = "ai/config-incomplete";
    throw err;
  }
  if (!aiInstancePromise) {
    aiInstancePromise = (async () => {
      const cfg = getFirebaseAiConfig();
      const [appSdk, authSdk, appCheckSdk, aiSdk] = await Promise.all([
        import(`${SDK_BASE}/firebase-app.js`),
        import(`${SDK_BASE}/firebase-auth.js`),
        import(`${SDK_BASE}/firebase-app-check.js`),
        import(`${SDK_BASE}/firebase-ai.js`)
      ]);

      const existing = appSdk.getApps().find((a) => a.name === SECONDARY_APP_NAME);
      const app = existing || appSdk.initializeApp(cfg.firebase, SECONDARY_APP_NAME);

      if (["localhost", "127.0.0.1"].includes(window.location.hostname)) {
        globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      }
      if (!existing) {
        appCheckSdk.initializeAppCheck(app, {
          provider: new appCheckSdk.ReCaptchaEnterpriseProvider(cfg.recaptchaSiteKey),
          isTokenAutoRefreshEnabled: true
        });
      }

      const authInstance = authSdk.getAuth(app);
      if (!authInstance.currentUser) {
        await authSdk.signInAnonymously(authInstance);
      }

      const ai = aiSdk.getAI(app, {
        backend: new aiSdk.AgentPlatformBackend("global")
      });
      return { aiSdk, ai };
    })().catch((err) => {
      aiInstancePromise = null;
      throw err;
    });
  }
  return aiInstancePromise;
}

/**
 * Giao diện chuẩn chung: stream({ modelId, system, contents, params, signal })
 * Lưu ý: Gemini 3.x/4.x trên Agent Platform không nhận temperature/topP/topK.
 */
export async function* stream({ modelId, system, contents, params = {}, signal }) {
  const { aiSdk, ai } = await getAiInstance();
  if (signal?.aborted) return;

  const generationConfig = { maxOutputTokens: params.maxOutputTokens || 8192 };
  if (params.thinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel: params.thinkingLevel };
  }

  const model = aiSdk.getGenerativeModel(ai, {
    model: modelId,
    systemInstruction: system || undefined,
    generationConfig
  });
  const result = await model.generateContentStream({ contents });
  let lastFinishReason = "";
  for await (const chunk of result.stream) {
    if (signal?.aborted) break;
    const text = typeof chunk.text === "function" ? chunk.text() : "";
    const finishReason = chunk?.candidates?.[0]?.finishReason || "";
    if (finishReason) lastFinishReason = finishReason;
    if (text || finishReason) yield { text, finishReason };
  }
  if (!signal?.aborted && lastFinishReason) {
    yield { text: "", finishReason: lastFinishReason };
  }
}

export async function refreshConfig() {
  aiInstancePromise = null;
}
