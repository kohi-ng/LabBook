/**
 * Cấu hình kết nối Trợ lý AI (Firebase AI Logic / Vertex AI) cho LabBook.
 *
 * HƯỚNG DẪN NHANH CHO QUẢN TRỊ VIÊN:
 * 1. Trong Firebase Console của project LabBook -> mục "AI Logic" -> bấm "Get started"
 *    và chọn nhà cung cấp:
 *    - "Vertex AI Gemini API" (mặc định: AI_PROVIDER = "vertex_firebase"), HOẶC
 *    - "Gemini Developer API" (đổi AI_PROVIDER = "google_ai" nếu dùng gói miễn phí).
 * 2. Nếu đổi vùng xử lý Vertex AI (ví dụ "global" hoặc "asia-southeast1"), chỉnh VERTEX_LOCATION.
 * 3. Nếu project bật bắt buộc Firebase App Check, điền reCAPTCHA site key vào APP_CHECK_SITE_KEY.
 * 4. Nếu muốn đi qua backend proxy riêng của bạn thay vì SDK trực tiếp, đặt AI_PROVIDER = "proxy"
 *    và điền URL HTTPS vào PROXY_ENDPOINT.
 */

export const AI_PROVIDER = "google_ai"; // "google_ai" (Gemini Developer API) | "vertex_firebase" | "proxy"
export const VERTEX_LOCATION = "us-central1"; // "us-central1" | "global" | "asia-southeast1"

// Ghim phiên bản cố định cho Firebase AI Logic Web SDK (chỉ lazy-import khi người dùng có quyền AI mở khung chat).
export const FIREBASE_AI_SDK_VERSION = "12.18.0";
export const FIREBASE_APP_SDK_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_AI_SDK_VERSION}/firebase-app.js`;
export const VERTEX_SDK_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_AI_SDK_VERSION}/firebase-ai.js`;
export const APP_CHECK_SDK_URL = `https://www.gstatic.com/firebasejs/${FIREBASE_AI_SDK_VERSION}/firebase-app-check.js`;
export const AI_FIREBASE_APP_NAME = "labbook-ai";

// Tùy chọn App Check (để trống nếu chưa bật App Check cho web app).
export const APP_CHECK_SITE_KEY = "";
export const APP_CHECK_PROVIDER = "recaptcha_v3"; // "recaptcha_v3" | "recaptcha_enterprise"

// Tùy chọn Proxy HTTPS (chỉ dùng khi AI_PROVIDER === "proxy").
export const PROXY_ENDPOINT = "";

// Giới hạn đính kèm ảnh & ngữ cảnh hội thoại.
export const MAX_ATTACHMENTS = 3;
export const MAX_IMAGE_EDGE = 1280;
export const IMAGE_QUALITY = 0.82;
export const MAX_HISTORY_TURNS = 10;
export const MAX_CONTEXT_CHARS = 12000;

export const DEFAULT_GENERATION_CONFIG = {
  temperature: 0.4,
  topP: 0.9,
  maxOutputTokens: 2048
};
