// Quản lý ngữ cảnh AI theo LabBook: Bước, Thí nghiệm, Cả bài, Pha chế, Đoạn bôi đen, Bản nháp Kế hoạch.
// Các hàm cốt lõi là hàm thuần để kiểm thử trực tiếp bằng Node (.mjs).

export const TOKEN_WARN_LIMIT = 400000;
export const TOKEN_MAX_LIMIT = 800000;

export const STEP_PART_DEFS = Object.freeze([
  ["guide", "Hướng dẫn"],
  ["data", "Số liệu đã ghi"],
  ["obs", "Hiện tượng"],
  ["exp", "Giải thích"]
]);

export const SECTION_MODE_DEFS = Object.freeze([
  ["titles", "Chỉ tiêu đề"],
  ["full", "Đầy đủ"]
]);

export const EXP_MODE_DEFS = Object.freeze([
  ["toc", "Mục lục"],
  ["full", "Đầy đủ"]
]);

const plain = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const snip = (t, n = 44) => {
  const s = plain(t);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};
const secTag = (si) => (si === 0 ? "CB" : `TN${si}`);

export function estimateTokensFromChars(chars) {
  return Math.ceil(Math.max(0, Number(chars) || 0) / 3);
}

export function estimateTokens(contexts) {
  const chars = (contexts || []).reduce((sum, item) => sum + String(item?.text || "").length, 0);
  return { chars, tokens: estimateTokensFromChars(chars) };
}

/**
 * Dựng danh sách toàn bộ nguồn ngữ cảnh khả dụng từ dữ liệu thuần của LabBook.
 * @param {object} data - { experiment (normalized), logs, calcText, highlight, plannerDraft }
 */
export function buildContextCatalog({ experiment = null, logs = {}, calcText = "", highlight = null, plannerDraft = null } = {}) {
  const items = [];

  if (calcText && String(calcText).trim()) {
    const text = `[Tab Pha chế]\n${String(calcText).trim()}`;
    items.push({
      id: "calc",
      kind: "calc",
      label: "Pha chế đang tính",
      group: "Pha chế",
      text,
      parts: null
    });
  }

  if (highlight?.text && String(highlight.text).trim()) {
    const label = highlight.label || "Đoạn bôi đen";
    items.push({
      id: "highlight",
      kind: "highlight",
      label,
      group: "Đoạn chọn",
      text: `[${label}]\n${String(highlight.text).trim()}`,
      parts: null
    });
  }

  if (plannerDraft?.text && String(plannerDraft.text).trim()) {
    const label = plannerDraft.label || "Bản nháp Kế hoạch";
    items.push({
      id: "draft",
      kind: "draft",
      label,
      group: "Kế hoạch",
      text: `[${label}]\n${String(plannerDraft.text).trim()}`,
      parts: null
    });
  }

  if (experiment && Array.isArray(experiment.sections)) {
    const expTitle = plain(experiment.title) || "Bài thí nghiệm";
    const expTocLines = [`[Cả bài: ${expTitle}]`];
    const expFullLines = [`[Cả bài: ${expTitle}]`];

    experiment.sections.forEach((sec, si) => {
      const tag = secTag(si);
      const secName = plain(sec.section_name) || (si === 0 ? "Chuẩn bị" : `Thí nghiệm ${si}`);
      const secTitleLines = [`[${tag} · ${secName}]`];
      const secFullLines = [`[${tag} · ${secName}]`];
      expTocLines.push(`- ${tag}: ${secName} (${sec.steps.length} bước)`);

      (sec.steps || []).forEach((step, ti) => {
        const num = `${si}.${ti + 1}`;
        const stepTitle = plain(step.title) || snip(step.text, 40);
        const log = logs?.[step.id] || null;
        const guideLines = [];
        if (step.title) guideLines.push(`Tiêu đề: ${plain(step.title)}`);
        if (step.text) guideLines.push(`Hướng dẫn: ${String(step.text).trim()}`);
        const dataText = log && log.input_data != null && log.input_data !== ""
          ? `Số liệu đã ghi: ${log.input_data} ${log.input_unit || ""}`.trim()
          : "";
        const obsText = log?.observation_text ? `Hiện tượng đã ghi: ${String(log.observation_text).trim()}` : "";
        const expText = log?.explanation_text ? `Giải thích & PTPƯ: ${String(log.explanation_text).trim()}` : "";

        const parts = {
          guide: guideLines.join("\n"),
          data: dataText,
          obs: obsText,
          exp: expText
        };

        secTitleLines.push(`  - Bước ${num}: ${stepTitle}`);
        const stepFull = [`Bước ${num} (${stepTitle})`, parts.guide, parts.data, parts.obs, parts.exp]
          .filter(Boolean)
          .join("\n");
        secFullLines.push(stepFull);

        items.push({
          id: `step:${step.id}`,
          kind: "step",
          stepId: step.id,
          sectionId: sec.id,
          si,
          ti,
          num,
          secTag: tag,
          short: stepTitle,
          label: `Bước ${num} · ${snip(stepTitle, 28)}`,
          group: `${tag} · ${secName}`,
          header: `[Bài: ${expTitle} · ${tag}: ${secName} · Bước ${num}]`,
          parts
        });
      });

      expFullLines.push(secFullLines.join("\n"));

      items.push({
        id: `section:${sec.id}`,
        kind: "section",
        sectionId: sec.id,
        si,
        label: `Cả ${tag} · ${snip(secName, 24)}`,
        group: "Thí nghiệm",
        modes: {
          titles: secTitleLines.join("\n"),
          full: secFullLines.join("\n")
        }
      });
    });

    items.push({
      id: `exp:${experiment.id || "current"}`,
      kind: "exp",
      label: `Cả bài · ${snip(expTitle, 24)}`,
      group: "Toàn bài",
      modes: {
        toc: expTocLines.join("\n"),
        full: expFullLines.join("\n")
      }
    });
  }

  return items;
}

/** Chọn ngữ cảnh mặc định: bước đang mở ở Quy trình + thông số Pha chế (nếu có). */
export function defaultSelectedIds(catalog, currentStepId = null) {
  const ids = [];
  if (currentStepId && catalog.some((i) => i.id === `step:${currentStepId}`)) {
    ids.push(`step:${currentStepId}`);
  }
  if (catalog.some((i) => i.id === "calc")) {
    ids.push("calc");
  }
  return ids;
}

/**
 * Kết xuất các chip ngữ cảnh đang chọn thành mảng `{ id, label, kind, text, chars, ... }`.
 * Tự động loại trùng (nếu chọn cả bài full → bỏ section/step con; nếu chọn cả section full → bỏ step con).
 */
export function resolveContexts(catalog, selectedIds, partSelections = {}) {
  const uniqueIds = Array.from(new Set(Array.isArray(selectedIds) ? selectedIds : []));
  const byId = new Map(catalog.map((item) => [item.id, item]));

  const hasFullExp = uniqueIds.some((id) => {
    const it = byId.get(id);
    return it?.kind === "exp" && (partSelections[id] || "full") === "full";
  });
  const fullSections = new Set(
    uniqueIds
      .map((id) => byId.get(id))
      .filter((it) => it?.kind === "section" && (partSelections[it.id] || "full") === "full")
      .map((it) => it.sectionId)
  );

  const resolved = [];
  for (const id of uniqueIds) {
    const item = byId.get(id);
    if (!item) continue;
    if (hasFullExp && (item.kind === "section" || item.kind === "step")) continue;
    if (item.kind === "step" && fullSections.has(item.sectionId)) continue;

    let text = "";
    if (item.kind === "step") {
      const chosen = Array.isArray(partSelections[id]) ? partSelections[id] : ["guide", "data", "obs", "exp"];
      const body = chosen.map((k) => item.parts?.[k]).filter(Boolean).join("\n");
      text = body ? `${item.header}\n${body}` : "";
    } else if (item.kind === "section") {
      const mode = partSelections[id] === "titles" ? "titles" : "full";
      text = item.modes[mode] || "";
    } else if (item.kind === "exp") {
      const mode = partSelections[id] === "toc" ? "toc" : "full";
      text = item.modes[mode] || "";
    } else {
      text = item.text || "";
    }

    if (text) {
      resolved.push({
        ...item,
        text,
        chars: text.length,
        tokens: estimateTokensFromChars(text.length)
      });
    }
  }
  return resolved;
}

/**
 * Cắt ngữ cảnh theo ngân sách token (theo đơn vị khối nguyên vẹn — KHÔNG cắt giữa câu/công thức).
 */
export function trimContextsByBudget(contexts, maxTokens = TOKEN_MAX_LIMIT) {
  const kept = [];
  const dropped = [];
  let usedTokens = 0;
  for (const ctx of contexts || []) {
    const t = estimateTokensFromChars(ctx.text?.length || 0);
    if (usedTokens + t <= maxTokens) {
      kept.push(ctx);
      usedTokens += t;
    } else {
      dropped.push(ctx);
    }
  }
  return { kept, dropped, tokens: usedTokens };
}

/**
 * Dựng system instruction thống nhất cho LabBook.
 * Quy ước công thức: dùng $...$ (nội dòng) hoặc $$...$$ (khối) và \ce{...} (KaTeX + mhchem đã nạp sẵn).
 */
export function composeSystemInstruction(contexts = [], includeContext = true) {
  const base = [
    "Bạn là trợ lý thực hành Hóa học Vô cơ tại bàn thí nghiệm (LabBook / LABMANA).",
    includeContext && contexts.length
      ? "Trả lời bằng tiếng Việt, ngắn gọn, thực chiến, gạch đầu dòng rõ ràng để đọc lướt trên điện thoại; bám sát NGỮ CẢNH THÍ NGHIỆM bên dưới. Nếu câu hỏi nằm ngoài ngữ cảnh, nói rõ rồi trả lời bằng kiến thức hóa học chung."
      : "Trả lời bằng tiếng Việt như trợ lý hóa học tại phòng thí nghiệm: ngắn gọn, thực chiến, gạch đầu dòng rõ ràng để đọc lướt trên điện thoại.",
    "Nếu liên quan axit/kiềm đặc, chất oxy hóa mạnh, phản ứng tỏa nhiệt mạnh hoặc khí độc, đặt dòng CẢNH BÁO AN TOÀN lên dòng đầu tiên.",
    "Viết công thức và phương trình hóa học bằng LaTeX trong $...$ (nội dòng) hoặc $$...$$ (khối), sử dụng \\ce{...} cho công thức hóa học (ví dụ $\\ce{CuSO4 + 2NaOH -> Cu(OH)2 v + Na2SO4}$).",
    "Không bịa số liệu đo hoặc hiện tượng chưa có; nếu thiếu dữ kiện thì nói rõ."
  ].join("\n");

  if (!includeContext || !contexts.length) return base;
  const blocks = contexts.map((c) => c.text).filter(Boolean).join("\n\n");
  return `${base}\n\n=== NGỮ CẢNH THÍ NGHIỆM ===\n${blocks}`;
}

/** Gợi ý câu hỏi nhanh phụ thuộc ngữ cảnh đang mở. */
export function getQuickSuggestions(contexts = []) {
  const stepCtx = (contexts || []).find((c) => c.kind === "step");
  const calcCtx = (contexts || []).find((c) => c.kind === "calc");
  const hlCtx = (contexts || []).find((c) => c.kind === "highlight");

  if (hlCtx) {
    return [
      "Giải thích rõ đoạn đã chọn",
      "Viết phương trình phản ứng liên quan",
      "Lưu ý an toàn cần tránh ở đoạn này",
      "Tóm tắt thành 3 ý dễ nhớ"
    ];
  }
  if (stepCtx) {
    return [
      `Giải thích hiện tượng bước ${stepCtx.num}`,
      `Viết PTPƯ minh họa cho bước ${stepCtx.num}`,
      `Lưu ý an toàn khi làm bước ${stepCtx.num}`,
      `Sai số có thể gặp ở bước ${stepCtx.num}`
    ];
  }
  if (calcCtx) {
    return [
      "Kiểm tra lại phép tính pha chế này",
      "Thứ tự pha và lưu ý an toàn",
      "Cách chọn dụng cụ đo chính xác nhất",
      "Nếu nồng độ bị lệch thì xử lý thế nào?"
    ];
  }
  return [
    "Cách pha loãng axit đặc an toàn",
    "Phân biệt kết tủa các muối đồng, sắt, nhôm",
    "Mẹo đọc vạch chia pipet và bình định mức",
    "Cách trình bày phần Giải thích & PTPƯ trong báo cáo"
  ];
}
