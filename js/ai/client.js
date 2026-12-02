import { canUseAI } from "../core/auth.js";
import { firebaseConfig, isConfigured } from "../config/firebase-config.js";
import { getGlobalAIConfig } from "../data/ai-access.js";
import {
  AI_FIREBASE_APP_NAME,
  AI_PROVIDER,
  APP_CHECK_PROVIDER,
  APP_CHECK_SDK_URL,
  APP_CHECK_SITE_KEY,
  DEFAULT_GENERATION_CONFIG,
  FIREBASE_APP_SDK_URL,
  MAX_HISTORY_TURNS,
  PROXY_ENDPOINT,
  VERTEX_LOCATION,
  VERTEX_SDK_URL
} from "./config.js";
import { buildSystemInstruction } from "./context.js";
import { getModelById } from "./models.js";

const conversationsByKey = new Map();
let aiRuntimePromise = null;

function sessionKey(unitId) {
  return unitId || "__general__";
}

export function getConversation(unitId) {
  const key = sessionKey(unitId);
  if (!conversationsByKey.has(key)) conversationsByKey.set(key, []);
  return conversationsByKey.get(key);
}

export function clearConversation(unitId) {
  conversationsByKey.set(sessionKey(unitId), []);
}

export function clearAllConversations() {
  conversationsByKey.clear();
}

function buildUserParts(text, attachments = []) {
  const parts = [];
  if (text && text.trim()) parts.push({ text: text.trim() });
  for (const att of attachments) {
    if (att?.data && att?.mimeType) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.data
        }
      });
    }
  }
  return parts;
}

function buildSdkHistory(messages, memoryTurns = MAX_HISTORY_TURNS) {
  const turns = Math.max(1, Number(memoryTurns) || MAX_HISTORY_TURNS);
  const recent = messages.slice(-(turns * 2));
  const history = [];
  for (const msg of recent) {
    if (!msg || (msg.role !== "user" && msg.role !== "model")) continue;
    const parts = [];
    if (msg.text) parts.push({ text: msg.text });
    if (msg.role === "user" && Array.isArray(msg.attachments)) {
      for (const att of msg.attachments) {
        if (att?.data && att?.mimeType) {
          parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
        }
      }
    }
    if (parts.length) history.push({ role: msg.role, parts });
  }
  return history;
}

function createBackend(aiMod) {
  if (AI_PROVIDER === "google_ai" && typeof aiMod.GoogleAIBackend === "function") {
    return new aiMod.GoogleAIBackend();
  }
  if (typeof aiMod.VertexAIBackend === "function") {
    return new aiMod.VertexAIBackend(VERTEX_LOCATION);
  }
  if (typeof aiMod.AgentPlatformBackend === "function") {
    return new aiMod.AgentPlatformBackend(VERTEX_LOCATION);
  }
  return undefined;
}

async function loadFirebaseAIRuntime() {
  if (aiRuntimePromise) return aiRuntimePromise;
  aiRuntimePromise = (async () => {
    if (!isConfigured) {
      throw new Error("Firebase chưa được cấu hình trong js/config/firebase-config.js.");
    }
    const [appMod, aiMod] = await Promise.all([
      import(FIREBASE_APP_SDK_URL),
      import(VERTEX_SDK_URL)
    ]);

    const existing = appMod.getApps?.().find(item => item.name === AI_FIREBASE_APP_NAME);
    const aiApp = existing || appMod.initializeApp(firebaseConfig, AI_FIREBASE_APP_NAME);

    if (APP_CHECK_SITE_KEY) {
      try {
        const appCheckMod = await import(APP_CHECK_SDK_URL);
        const ProviderClass = APP_CHECK_PROVIDER === "recaptcha_enterprise"
          ? appCheckMod.ReCaptchaEnterpriseProvider
          : appCheckMod.ReCaptchaV3Provider;
        if (ProviderClass && typeof appCheckMod.initializeAppCheck === "function") {
          appCheckMod.initializeAppCheck(aiApp, {
            provider: new ProviderClass(APP_CHECK_SITE_KEY),
            isTokenAutoRefreshEnabled: true
          });
        }
      } catch (appCheckError) {
        console.warn("Không khởi tạo được App Check cho AI.", appCheckError);
      }
    }

    let aiService = null;
    if (typeof aiMod.getAI === "function") {
      const backend = createBackend(aiMod);
      aiService = backend ? aiMod.getAI(aiApp, { backend }) : aiMod.getAI(aiApp);
    } else if (typeof aiMod.getVertexAI === "function") {
      aiService = aiMod.getVertexAI(aiApp, { location: VERTEX_LOCATION });
    } else {
      throw new Error("SDK Firebase AI Logic không tương thích. Hãy kiểm tra VERTEX_SDK_URL trong js/ai/config.js.");
    }

    return { aiMod, aiService };
  })().catch(error => {
    aiRuntimePromise = null;
    throw error;
  });
  return aiRuntimePromise;
}

export function mapAIError(error) {
  if (!error) return "Đã xảy ra lỗi không xác định khi gọi Trợ lý AI.";
  if (error.name === "AbortError") return "Đã dừng sinh câu trả lời.";
  const raw = String(error.message || error.code || error);
  const lower = raw.toLowerCase();

  if (lower.includes("app-check") || lower.includes("app check") || lower.includes("appcheck")) {
    return "Yêu cầu bị từ chối bởi Firebase App Check. Quản trị viên cần cấu hình APP_CHECK_SITE_KEY trong js/ai/config.js hoặc kiểm tra cài đặt App Check trên Firebase Console.";
  }
  if (lower.includes("api-not-enabled") || lower.includes("not enabled") ||
      lower.includes("firebasevertexai") || lower.includes("aiplatform") ||
      lower.includes("permission_denied") || lower.includes("403")) {
    return "Dịch vụ Firebase AI Logic / Vertex AI chưa được bật hoặc chưa cấp quyền trên project Firebase. Hãy vào Firebase Console → AI Logic → Get started để kích hoạt.";
  }
  if (lower.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted") || lower.includes("rate")) {
    return "Hệ thống AI đang tạm hết hạn mức (quota) hoặc quá tải. Vui lòng thử lại sau ít phút.";
  }
  if (lower.includes("not found") || lower.includes("404") || (lower.includes("unsupported") && lower.includes("model"))) {
    return `Model đã chọn chưa khả dụng ở vùng ${VERTEX_LOCATION}. Hãy thử đổi sang model khác hoặc chỉnh cấu hình trong js/ai/config.js.`;
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("network") || lower.includes("offline")) {
    return "Không kết nối được tới máy chủ AI. Vui lòng kiểm tra kết nối mạng rồi thử lại.";
  }
  return raw;
}

async function sendViaProxy({ modelId, systemInstruction, contents, generationConfig, signal, onChunk }) {
  if (!PROXY_ENDPOINT) {
    throw new Error("Chưa cấu hình PROXY_ENDPOINT trong js/ai/config.js.");
  }
  const response = await fetch(PROXY_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelId,
      systemInstruction,
      contents,
      generationConfig
    }),
    signal
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Máy chủ proxy AI trả lỗi (${response.status})${detail ? `: ${detail.slice(0, 160)}` : "."}`);
  }
  const data = await response.json();
  const reply = data?.text || data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  if (onChunk && reply) onChunk(reply);
  return reply;
}

export async function sendAIMessage({
  unitId = null,
  prompt = "",
  attachments = [],
  modelId = null,
  maxOutputTokens = null,
  memoryTurns = MAX_HISTORY_TURNS,
  includeContext = true,
  context = null,
  selectionText = "",
  signal = null,
  onChunk = null
} = {}) {
  if (!canUseAI()) {
    throw new Error("Tài khoản của bạn chưa được cấp quyền sử dụng Trợ lý AI.");
  }

  const globalConfig = await getGlobalAIConfig();
  if (!globalConfig.enabled) {
    throw new Error("Trợ lý AI hiện đang được quản trị viên tạm tắt trên toàn hệ thống.");
  }

  const parts = buildUserParts(prompt, attachments);
  if (!parts.length) {
    throw new Error("Hãy nhập câu hỏi hoặc đính kèm hình ảnh trước khi gửi.");
  }

  const resolvedModelId = (typeof modelId === "string" && modelId.trim())
    ? modelId.trim()
    : getModelById(globalConfig.defaultModel).id;

  const generationConfig = {
    ...DEFAULT_GENERATION_CONFIG,
    ...(Number.isFinite(Number(maxOutputTokens)) && Number(maxOutputTokens) > 0
      ? { maxOutputTokens: Number(maxOutputTokens) }
      : {})
  };

  const systemInstruction = buildSystemInstruction({
    includeContext,
    context,
    selectionText,
    customInstruction: globalConfig.systemInstruction
  });

  const conversation = getConversation(unitId);
  const historyContents = buildSdkHistory(conversation, memoryTurns);
  const fullContents = [...historyContents, { role: "user", parts }];

  const userMessage = {
    id: `u-${Date.now()}`,
    role: "user",
    text: prompt.trim(),
    attachments: attachments.map(item => ({
      id: item.id,
      name: item.name,
      mimeType: item.mimeType,
      data: item.data,
      previewUrl: item.previewUrl,
      sizeBytes: item.sizeBytes || 0
    })),
    createdAt: Date.now()
  };
  conversation.push(userMessage);

  let fullText = "";
  try {
    if (AI_PROVIDER === "proxy") {
      fullText = await sendViaProxy({
        modelId: resolvedModelId,
        systemInstruction,
        contents: fullContents,
        generationConfig,
        signal,
        onChunk
      });
    } else {
      const { aiMod, aiService } = await loadFirebaseAIRuntime();
      const generativeModel = aiMod.getGenerativeModel(aiService, {
        model: resolvedModelId,
        systemInstruction,
        generationConfig
      });

      const requestPayload = { contents: fullContents };
      const requestOptions = signal ? { signal } : undefined;

      if (typeof generativeModel.generateContentStream === "function") {
        const streamResult = await generativeModel.generateContentStream(requestPayload, requestOptions);
        for await (const chunk of streamResult.stream) {
          if (signal?.aborted) break;
          const delta = typeof chunk.text === "function" ? chunk.text() : "";
          if (delta) {
            fullText += delta;
            if (onChunk) onChunk(fullText);
          }
        }
        if (!fullText && streamResult.response) {
          const finalResponse = await streamResult.response;
          const fallbackText = typeof finalResponse?.text === "function" ? finalResponse.text() : "";
          if (fallbackText) {
            fullText = fallbackText;
            if (onChunk) onChunk(fullText);
          }
        }
      } else {
        const result = await generativeModel.generateContent(requestPayload, requestOptions);
        fullText = typeof result?.response?.text === "function" ? result.response.text() : "";
        if (onChunk && fullText) onChunk(fullText);
      }
    }

    const assistantMessage = {
      id: `m-${Date.now()}`,
      role: "model",
      text: fullText || (signal?.aborted ? "_Đã dừng sinh câu trả lời._" : "_AI chưa trả về nội dung._"),
      modelId: resolvedModelId,
      aborted: Boolean(signal?.aborted),
      createdAt: Date.now()
    };
    conversation.push(assistantMessage);
    return assistantMessage;
  } catch (error) {
    if (signal?.aborted || error?.name === "AbortError") {
      const partialMessage = {
        id: `m-${Date.now()}`,
        role: "model",
        text: fullText ? `${fullText}\n\n_(Đã dừng sinh câu trả lời.)_` : "_Đã dừng sinh câu trả lời._",
        modelId: resolvedModelId,
        aborted: true,
        createdAt: Date.now()
      };
      conversation.push(partialMessage);
      return partialMessage;
    }
    conversation.pop();
    throw new Error(mapAIError(error));
  }
}
