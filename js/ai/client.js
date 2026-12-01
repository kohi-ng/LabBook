// Điều phối gọi AI (streaming, fallback 429/500/503, chặn 404, abort, kiểm tra 20MB, ánh xạ lỗi tiếng Việt).
import { PROVIDERS, getProvider } from "./config.js";
import { cascadeFrom, getModelLabel } from "./models.js";
import { MAX_REQUEST_BYTES, estimatePayloadBytes } from "./attachments.js";

const RETRY_STATUS = new Set([429, 500, 503]);

async function loadProviderModule(providerName) {
  if (providerName === PROVIDERS.FIREBASE_AI_LOGIC) {
    return import("./providers/firebase-ai-logic.js");
  }
  return import("./providers/gemini-direct.js");
}

export function requestStatus(error) {
  const status = Number(
    error && (
      error.status ||
      error.customErrorData?.status ||
      error.customData?.status
    )
  );
  if (status) return status;
  const msg = String(error?.message || error?.code || "");
  const m = msg.match(/\b(400|401|403|404|429|500|503)\b/);
  return m ? Number(m[1]) : 0;
}

export function getAiErrorMessage(error) {
  if (error?.name === "AbortError") return "Đã dừng tạo câu trả lời.";
  const code = error?.code || error?.message || "";
  if (code === "ai/request-too-large") return "Yêu cầu vượt giới hạn 20 MB. Hãy bỏ bớt tệp đính kèm hoặc giảm số lượt nhớ.";
  if (code === "ai/config-incomplete") return "Chưa cấu hình AI. Xem Cài đặt → AI hoặc hướng dẫn SETUP_AI.md.";
  if (code === "ai/safety-blocked") return "Nội dung bị chặn bởi bộ lọc an toàn của Gemini. Hãy diễn đạt lại rõ ràng hơn.";
  if (code === "ai/empty-response") return "AI không trả về nội dung. Thử hỏi lại ngắn gọn hơn.";

  const status = requestStatus(error);
  if (status === 401) return "Xác thực không hợp lệ (401). Kiểm tra API key hoặc đăng nhập Firebase.";
  if (status === 403) return "Bị từ chối (403): kiểm tra giới hạn HTTP referrer, App Check hoặc quyền AI Logic.";
  if (status === 429) return "Đã vượt hạn mức hoặc tốc độ yêu cầu (429). Vui lòng thử lại sau.";
  if (status === 404) {
    const id = error?.modelId || "đã chọn";
    return `Không tìm thấy model "${id}" (404). Model có thể đã dừng hoạt động — hãy chọn model khác.`;
  }
  if (status === 400) return "Yêu cầu không hợp lệ (400). Kiểm tra model, tệp đính kèm hoặc tham số.";
  return "Yêu cầu AI thất bại" + (error?.message ? `: ${error.message}` : ". Vui lòng thử lại sau.");
}

export function buildContents(history, prompt, attachments = []) {
  const cleanHistory = (history || [])
    .filter((m) => m && !m.error && !m.failed && typeof m.text === "string" && m.text.trim())
    .map((m) => ({
      role: m.role === "assistant" || m.role === "model" ? "model" : "user",
      parts: [{ text: m.text }]
    }));
  while (cleanHistory.length && cleanHistory[0].role !== "user") cleanHistory.shift();

  const parts = [];
  if (prompt) parts.push({ text: prompt });
  for (const att of attachments || []) {
    parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
  }
  cleanHistory.push({ role: "user", parts });
  return cleanHistory;
}

export function estimateMessageRequestBytes({ history, prompt, attachments, systemInstruction }) {
  return estimatePayloadBytes({
    systemInstruction: systemInstruction || "",
    contents: buildContents(history, prompt, attachments)
  });
}

function attachModelId(error, modelId) {
  if (error && typeof error === "object") {
    try { error.modelId = modelId; return error; } catch { /* wrap */ }
  }
  const wrapped = new Error(String(error?.message || error || "AI request failed"));
  wrapped.status = requestStatus(error);
  wrapped.code = error?.code;
  wrapped.modelId = modelId;
  return wrapped;
}

/**
 * Gọi AI theo dạng streaming, hỗ trợ fallback 429/500/503, không retry 404.
 */
export async function streamMessage({
  modelId,
  history = [],
  prompt = "",
  attachments = [],
  systemInstruction = "",
  params = {},
  signal = null,
  provider = null,
  onDelta = () => {},
  onRetry = () => {},
  onFallback = () => {}
}) {
  const contents = buildContents(history, prompt, attachments);
  if (estimatePayloadBytes({ systemInstruction, contents }) > MAX_REQUEST_BYTES) {
    const err = new Error("ai/request-too-large");
    err.code = "ai/request-too-large";
    throw err;
  }
  if (signal?.aborted) return { modelId, cancelled: true, finishReason: "" };

  const activeProvider = provider || getProvider();
  const mod = await loadProviderModule(activeProvider);
  const candidates = cascadeFrom(modelId);
  let lastError = null;
  let refreshed = false;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (signal?.aborted) return { modelId: candidate, cancelled: true, finishReason: "" };

    let finishReason = "";
    try {
      for await (const chunk of mod.stream({
        modelId: candidate,
        system: systemInstruction,
        contents,
        params,
        signal
      })) {
        if (signal?.aborted) break;
        if (chunk.text) onDelta(chunk.text);
        if (chunk.finishReason) finishReason = chunk.finishReason;
      }

      if (candidate !== candidates[0]) {
        onFallback(getModelLabel(candidate), getModelLabel(candidates[0]));
      }
      return {
        modelId: candidate,
        cancelled: Boolean(signal?.aborted),
        finishReason,
        fallbackFrom: candidate !== candidates[0] ? candidates[0] : null
      };
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") {
        return { modelId: candidate, cancelled: true, finishReason };
      }
      const status = requestStatus(err);
      // Với gemini-direct: nếu 401/403, thử tải lại config/gemini từ Firestore đúng 1 lần.
      if (!refreshed && activeProvider === PROVIDERS.DIRECT && (status === 401 || status === 403)) {
        refreshed = true;
        try { await mod.refreshConfig(); i -= 1; continue; } catch { /* fall through */ }
      }
      if (RETRY_STATUS.has(status) && i < candidates.length - 1) {
        lastError = attachModelId(err, candidate);
        onRetry(getModelLabel(candidate), getModelLabel(candidates[i + 1]), status);
        continue;
      }
      throw attachModelId(err, candidate);
    }
  }

  throw lastError || new Error("Không có mô hình AI nào khả dụng.");
}

/** Tiện ích gom toàn bộ kết quả stream thành một chuỗi (dùng cho AI Compose & Kiểm tra kết nối). */
export async function generateOnce(options) {
  let text = "";
  let fallbackNote = "";
  const result = await streamMessage({
    ...options,
    onDelta(chunk) { text += chunk; options.onDelta?.(chunk); },
    onFallback(nextLabel, prevLabel) {
      fallbackNote = `${prevLabel} quá tải, đã chuyển sang ${nextLabel}.`;
      options.onFallback?.(nextLabel, prevLabel);
    }
  });
  return { ...result, text: text.trim(), note: fallbackNote };
}
