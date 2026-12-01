/**
 * Danh sách model Gemini khả dụng trong Trợ lý AI của LabBook.
 * Có thể thêm, bớt hoặc đổi thứ tự model trực tiếp trong mảng AI_MODELS.
 */

export const AI_MODELS = [
  {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    tier: "Cân bằng",
    description: "Phản hồi nhanh, cân bằng tốt giữa tốc độ và độ chính xác học thuật.",
    supportsVision: true
  },
  {
    id: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    tier: "Siêu tốc",
    description: "Trả lời tức thì, phù hợp tóm tắt nhanh và tra cứu khái niệm.",
    supportsVision: true
  },
  {
    id: "gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    tier: "Suy luận sâu",
    description: "Phân tích bài tập phức tạp, chứng minh công thức và giải thích nhiều bước.",
    supportsVision: true
  }
];

export const DEFAULT_MODEL_ID = AI_MODELS[0].id;

export function getModelById(modelId) {
  return AI_MODELS.find(item => item.id === modelId) || AI_MODELS[0];
}
