// Provider "gemini-direct": gọi Gemini REST API với SSE streaming (:streamGenerateContent?alt=sse).
import { loadDirectConfig } from "../config.js";

function buildGenerationConfig(params) {
  const cfg = { maxOutputTokens: params.maxOutputTokens || 8192 };
  if (params.thinkingLevel) {
    cfg.thinkingConfig = { thinkingLevel: params.thinkingLevel };
  } else if (params.thinkingBudget != null && params.thinkingBudget > 0) {
    cfg.thinkingConfig = { thinkingBudget: params.thinkingBudget };
  }
  return cfg;
}

/**
 * Gọi REST SSE và yield từng chunk `{ text, finishReason }`.
 * Giao diện chuẩn chung: stream({ modelId, system, contents, params, signal })
 */
export async function* stream({ modelId, system, contents, params = {}, signal }) {
  const cfg = await loadDirectConfig();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      system_instruction: system ? { parts: [{ text: system }] } : undefined,
      contents,
      generationConfig: buildGenerationConfig(params)
    })
  });

  if (!res.ok) {
    let detail = "";
    try {
      const json = await res.json();
      detail = json?.error?.message || "";
    } catch { /* ignore */ }
    const err = new Error(`HTTP ${res.status}${detail ? ": " + detail : ""}`);
    err.status = res.status;
    throw err;
  }

  if (!res.body || typeof res.body.getReader !== "function") {
    const data = await res.json();
    const cand = data?.candidates?.[0];
    if (data?.promptFeedback?.blockReason) {
      const err = new Error("ai/safety-blocked");
      err.code = "ai/safety-blocked";
      throw err;
    }
    const text = (cand?.content?.parts || []).map((p) => p.text || "").join("");
    if (text || cand?.finishReason) yield { text, finishReason: cand?.finishReason || "" };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let gotAnyText = false;

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        let data;
        try { data = JSON.parse(payload); } catch { continue; }
        if (data?.promptFeedback?.blockReason) {
          const err = new Error("ai/safety-blocked");
          err.code = "ai/safety-blocked";
          throw err;
        }
        const cand = data?.candidates?.[0];
        const text = (cand?.content?.parts || []).map((p) => p.text || "").join("");
        const finishReason = cand?.finishReason || "";
        if (text) gotAnyText = true;
        if (text || finishReason) yield { text, finishReason };
      }
    }
    if (!signal?.aborted && !gotAnyText) {
      const err = new Error("ai/empty-response");
      err.code = "ai/empty-response";
      throw err;
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

export async function refreshConfig() {
  return loadDirectConfig(true);
}
