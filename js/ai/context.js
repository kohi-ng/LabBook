import { MAX_CONTEXT_CHARS } from "./config.js";

let currentContext = {
  screen: "library",
  unitId: null,
  unit: null,
  sectionIdx: 0
};

const listeners = new Set();

function notify() {
  const snapshot = getLessonContext();
  for (const listener of listeners) listener(snapshot);
}

export function setLessonContext({ screen = "unit", unit = null, sectionIdx = 0 } = {}) {
  currentContext = {
    screen,
    unitId: unit?.id || null,
    unit: unit || null,
    sectionIdx: Number.isInteger(sectionIdx) ? sectionIdx : 0
  };
  notify();
}

export function clearLessonContext(screen = "library") {
  currentContext = {
    screen,
    unitId: null,
    unit: null,
    sectionIdx: 0
  };
  notify();
}

export function getLessonContext() {
  return { ...currentContext };
}

export function subscribeContext(fn) {
  listeners.add(fn);
  fn(getLessonContext());
  return () => listeners.delete(fn);
}

export function serializeBlock(block, index) {
  if (!block || typeof block !== "object") return "";
  switch (block.type) {
    case "text":
      return block.body || "";
    case "callout":
      return `[Ghi chú (${block.tone || "note"})${block.title ? ` — ${block.title}` : ""}]: ${block.body || ""}`;
    case "formula":
      return `[Công thức]: $$${block.latex || ""}$$${block.caption ? ` (${block.caption})` : ""}`;
    case "steps": {
      const items = (block.items || []).map((item, i) =>
        `  ${item.label || i + 1}. ${item.text || ""}${item.note ? ` (Lưu ý: ${item.note})` : ""}`
      ).join("\n");
      return `[Các bước${block.title ? ` — ${block.title}` : ""}]:\n${items}`;
    }
    case "quiz": {
      const options = (block.options || []).map((opt, i) =>
        `  ${String.fromCharCode(65 + i)}. ${opt}`
      ).join("\n");
      const answerLetter = Number.isInteger(block.answerIndex)
        ? String.fromCharCode(65 + block.answerIndex)
        : "?";
      return `[Câu hỏi trắc nghiệm #${index + 1}]: ${block.question || ""}\n${options}\nĐáp án đúng: ${answerLetter}${block.explanation ? `\nGiải thích: ${block.explanation}` : ""}`;
    }
    case "qa_reveal":
      return [
        `[Câu hỏi tự luận${block.label ? ` — ${block.label}` : ""}]: ${block.question || ""}`,
        block.hint ? `Gợi ý: ${block.hint}` : "",
        block.shortAnswer ? `Đáp án ngắn: ${block.shortAnswer}` : "",
        block.detail ? `Giải thích chi tiết: ${block.detail}` : ""
      ].filter(Boolean).join("\n");
    case "tabs_group": {
      const tabs = (block.tabs || []).map(tab =>
        `  - [${tab.label}]: ${tab.body || ""}${tab.note ? ` (Ghi chú: ${tab.note})` : ""}`
      ).join("\n");
      return `[Nhóm thẻ so sánh${block.title ? ` — ${block.title}` : ""}]:\n${tabs}`;
    }
    case "key_points": {
      const points = (block.items || []).map(item =>
        `  - ${item.badge ? `[${item.badge}] ` : ""}${item.heading || ""}: ${item.text || ""}`
      ).join("\n");
      return `[Ý chính cần nhớ${block.title ? ` — ${block.title}` : ""}]:\n${points}`;
    }
    case "image":
      return `[Hình ảnh]: ${block.alt || ""}${block.caption ? ` — ${block.caption}` : ""}`;
    default:
      return "";
  }
}

export function getContextSummaryLabel(ctx = currentContext) {
  if (!ctx?.unit) return "Chế độ hỏi đáp chung";
  const section = ctx.unit.sections?.[ctx.sectionIdx];
  if (!section) return `${ctx.unit.code || ""} ${ctx.unit.title || ""}`.trim();
  const label = section.label ? `Mục ${section.label}` : `Mục ${ctx.sectionIdx + 1}`;
  return `${label} · ${section.title}`;
}

export function getQuickPrompts(ctx = currentContext) {
  if (!ctx?.unit) {
    return [
      { label: "Tư vấn cách học hiệu quả", prompt: "Hãy gợi ý cho mình phương pháp học và ghi nhớ nhanh các khái niệm Hóa học đại cương và Hóa phân tích." },
      { label: "Ôn lại công thức cơ bản", prompt: "Tóm tắt ngắn gọn các công thức tính nồng độ mol, nồng độ đương lượng và pH cơ bản kèm đơn vị." }
    ];
  }
  const section = ctx.unit.sections?.[ctx.sectionIdx];
  const types = new Set((section?.blocks || []).map(b => b.type));
  const prompts = [
    { label: "Tóm tắt mục này", prompt: "Hãy tóm tắt ngắn gọn các ý cốt lõi nhất của mục đang học dưới dạng gạch đầu dòng dễ nhớ." }
  ];
  if (types.has("formula")) {
    prompts.push({
      label: "Giải thích công thức",
      prompt: "Hãy giải thích ý nghĩa từng đại lượng, điều kiện áp dụng và đơn vị của các công thức trong mục này."
    });
  }
  if (types.has("quiz") || types.has("qa_reveal") || ctx.unit.mode === "practice" || ctx.unit.mode === "assignment") {
    prompts.push({
      label: "Gợi ý cách giải bài tập",
      prompt: "Hãy hướng dẫn từng bước tư duy để giải bài tập/câu hỏi trong mục này (chỉ gợi ý phương pháp trước, không chỉ đưa đáp án cộc lốc)."
    });
  }
  if (types.has("steps")) {
    prompts.push({
      label: "Lỗi hay gặp khi thao tác",
      prompt: "Khi thực hiện các bước thao tác trong mục này ở phòng thí nghiệm, sinh viên thường mắc lỗi sai nào và cách tránh ra sao?"
    });
  }
  prompts.push({
    label: "Cho ví dụ tương tự",
    prompt: "Hãy đặt một ví dụ minh họa hoặc bài tập nhỏ tương tự nội dung mục này để mình tự luyện tập."
  });
  return prompts.slice(0, 4);
}

export function buildContextPromptBlock(ctx = currentContext, { selectionText = "" } = {}) {
  const parts = [];
  if (ctx?.unit) {
    const unit = ctx.unit;
    const sections = Array.isArray(unit.sections) ? unit.sections : [];
    const activeSection = sections[ctx.sectionIdx] || null;
    const outline = sections
      .map((sec, idx) => `${idx === ctx.sectionIdx ? "→ " : "  "}${idx + 1}. [${sec.label || idx + 1}] ${sec.title}`)
      .join("\n");

    parts.push([
      "=== NGỮ CẢNH BÀI HỌC HIỆN TẠI ===",
      `Môn học: ${unit.subject?.title || "Chưa rõ"}`,
      `Chương: ${unit.chapter?.title || "Chưa rõ"}`,
      `Bài: ${unit.code ? `${unit.code} — ` : ""}${unit.title || ""}`,
      `Định dạng: ${unit.mode || "lecture"}`,
      unit.summary ? `Tóm tắt bài: ${unit.summary}` : "",
      "Mục lục toàn bài:",
      outline
    ].filter(Boolean).join("\n"));

    if (activeSection) {
      const body = (activeSection.blocks || [])
        .map((block, index) => serializeBlock(block, index))
        .filter(Boolean)
        .join("\n\n");
      parts.push([
        `=== NỘI DUNG MỤC ĐANG MỞ (${activeSection.label || ctx.sectionIdx + 1}: ${activeSection.title}) ===`,
        body
      ].join("\n"));
    }
  }

  if (selectionText && selectionText.trim()) {
    parts.push(`=== ĐOẠN VĂN BẢN NGƯỜI HỌC VỪA BÔI ĐEN ===\n"""${selectionText.trim()}"""`);
  }

  const combined = parts.join("\n\n");
  if (combined.length <= MAX_CONTEXT_CHARS) return combined;
  return `${combined.slice(0, MAX_CONTEXT_CHARS)}\n...(nội dung ngữ cảnh đã được rút gọn để tối ưu tốc độ)...`;
}

export function buildSystemInstruction({
  includeContext = true,
  context = currentContext,
  selectionText = "",
  customInstruction = ""
} = {}) {
  const rules = [
    "Bạn là Trợ lý Học tập AI của LabBook — trợ giảng khoa học tận tâm, chính xác và ngắn gọn.",
    "Quy tắc trình bày & sư phạm:",
    "- Luôn trả lời bằng tiếng Việt rõ ràng, mạch lạc, giải thích đúng bản chất khoa học.",
    "- Dùng cú pháp Markdown chuẩn (tiêu đề ##/###, danh sách, bảng) và LaTeX chuẩn cho toán/hóa học: công thức nội dòng đặt trong `$ ... $`, công thức riêng dòng đặt trong `$$ ... $$`, công thức hóa học có thể dùng `\\ce{...}`.",
    "- Khi người học hỏi về câu hỏi trắc nghiệm hoặc bài tập, hãy hướng dẫn tư duy từng bước, chỉ rõ công thức/nguyên lý áp dụng thay vì chỉ đưa đáp án cộc lốc.",
    "- Bám sát ngữ cảnh bài học được cung cấp; nếu thông tin không có trong bài, hãy nói rõ đó là kiến thức mở rộng."
  ];

  if (customInstruction && customInstruction.trim()) {
    rules.push(`Chỉ dẫn bổ sung từ giảng viên:\n${customInstruction.trim()}`);
  }

  if (includeContext) {
    const ctxBlock = buildContextPromptBlock(context, { selectionText });
    if (ctxBlock) rules.push(ctxBlock);
  } else if (selectionText && selectionText.trim()) {
    rules.push(`=== ĐOẠN VĂN BẢN NGƯỜI HỌC VỪA BÔI ĐEN ===\n"""${selectionText.trim()}"""`);
  }

  return rules.join("\n\n");
}
