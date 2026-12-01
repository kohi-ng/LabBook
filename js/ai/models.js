// Nguồn duy nhất cho danh mục mô hình AI của LabBook (Tab AI + AI Compose).
export const MODELS_AS_OF = "2026-12-01";
export const MODEL_SOURCE = "https://firebase.google.com/docs/ai-logic/models";
export const CUSTOM_MODEL_RE = /^[A-Za-z0-9._/-]{1,120}$/;

export const MODELS = Object.freeze([
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: false,
    note: "Mặc định · nhanh, thông minh và cân bằng"
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: true,
    note: "Gần Carbon, phản hồi nhanh"
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: true,
    note: "Suy luận mạnh cho bài toán phức tạp"
  },
  {
    id: "gemini-4-argon",
    label: "Gemini 4 Argon",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: true,
    note: "Mô hình dòng Gemini 4"
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: false,
    note: "Hiệu năng cao, chi phí thấp"
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    group: "Chat đa phương thức",
    kind: "chat",
    needsBlaze: false,
    note: "Nhanh, tiết kiệm"
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    group: "Cũ",
    kind: "chat",
    needsBlaze: false,
    deprecated: true,
    note: "Sẽ dừng trên Agent Platform ngày 28/01/2027"
  },
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    group: "Cũ",
    kind: "chat",
    needsBlaze: false,
    deprecated: true,
    note: "Đã có bản thay thế Gemini 3.8 Flash"
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    group: "Cũ",
    kind: "chat",
    needsBlaze: false,
    deprecated: true,
    note: "Đã có bản thay thế Gemini 3.5 Flash-Lite"
  },
  {
    id: "gemini-3.1-pro-preview",
    label: "Gemini 3.1 Pro Preview",
    group: "Cũ",
    kind: "chat",
    needsBlaze: false,
    deprecated: true,
    note: "Bản xem trước; cân nhắc Gemini 4 Hydrogen"
  }
]);

export const DEFAULT_MODEL_ID = "gemini-4-hydrogen";
export const FALLBACK_MODEL_IDS = Object.freeze([
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite"
]);

export function isValidModelId(id) {
  return typeof id === "string" && CUSTOM_MODEL_RE.test(id.trim());
}

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || null;
}

export function getModelLabel(id) {
  const m = getModel(id);
  return m ? m.label : String(id || DEFAULT_MODEL_ID);
}

/** Rút gọn tên hiển thị trên chip thanh nhập. */
export function shortName(id) {
  const known = getModel(id);
  if (known) return known.label.replace(/^Gemini\s+/i, "");
  const parts = String(id || "").replace(/^gemini-/, "").split("-");
  const ver = parts.shift() || "";
  const rest = parts.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w));
  if (rest.length === 2 && rest[0] === "Flash" && rest[1] === "Lite") return `${ver} Lite`;
  return [ver, ...rest].filter(Boolean).join(" ") || "AI";
}

/** Danh sách thử lần lượt: model đang chọn → chuỗi dự phòng mặc định (bỏ trùng). */
export function cascadeFrom(startId) {
  const start = isValidModelId(startId) ? startId.trim() : DEFAULT_MODEL_ID;
  return Array.from(new Set([start, ...FALLBACK_MODEL_IDS]));
}
