// Unit test thuần (Node ESM, không cần bundler) cho các module logic AI của LabBook.
// Chạy: node tests/ai-logic.test.mjs
import assert from "node:assert/strict";
import {
  MODELS,
  MODELS_AS_OF,
  DEFAULT_MODEL_ID,
  FALLBACK_MODEL_IDS,
  isValidModelId,
  shortName,
  cascadeFrom
} from "../js/ai/models.js";
import {
  enforceTokenMargin,
  baseParamsFor
} from "../js/ai/params.js";
import {
  buildContextCatalog,
  defaultSelectedIds,
  resolveContexts,
  estimateTokens,
  trimContextsByBudget,
  composeSystemInstruction,
  getQuickSuggestions
} from "../js/ai/context.js";
import {
  getMimeType,
  estimatePayloadBytes,
  getAttachmentErrorMessage
} from "../js/ai/attachments.js";

// 1. Models
assert.ok(MODELS.length >= 6, "MODELS phải có danh mục model hiện hành");
assert.match(MODELS_AS_OF, /^\d{4}-\d{2}-\d{2}$/, "MODELS_AS_OF phải theo dạng YYYY-MM-DD");
assert.equal(DEFAULT_MODEL_ID, "gemini-4-hydrogen");
assert.ok(!MODELS.some((m) => m.id === "gemini-3.6-flash"), "Không đưa model đã dừng gemini-3.6-flash");
assert.equal(isValidModelId("gemini-4-hydrogen"), true);
assert.equal(isValidModelId("bad model id with space"), false);
assert.equal(shortName("gemini-4-hydrogen"), "4 Hydrogen");
assert.equal(shortName("gemini-3.5-flash-lite"), "3.5 Flash-Lite");
assert.deepEqual(
  cascadeFrom("gemini-4-carbon"),
  ["gemini-4-carbon", ...FALLBACK_MODEL_IDS]
);
assert.deepEqual(
  cascadeFrom("gemini-4-hydrogen"),
  [...FALLBACK_MODEL_IDS],
  "cascadeFrom không lặp lại model mặc định"
);

// 2. Params & token margin
assert.equal(enforceTokenMargin(2048, 512), 2512, "maxOutputTokens phải >= thinkingBudget + 2000");
assert.equal(enforceTokenMargin(8192, 512), 8192);
assert.equal(enforceTokenMargin(4096, null), 4096);
const p4 = baseParamsFor("gemini-4-carbon");
assert.ok(p4.maxOutputTokens >= 8192, "Gemini 4 Carbon có mặc định maxOutputTokens đủ lớn");

// 3. Context catalog, deduplication, part selection, token budget, system instruction
const sampleExp = {
  id: "exp1",
  title: "Phản ứng nhóm IIA",
  sections: [
    {
      id: "sec0",
      section_name: "Chuẩn bị",
      steps: [{ id: "st1", title: "Cân mẫu", text: "Cân 1,0 g CuSO4" }]
    },
    {
      id: "sec1",
      section_name: "Thí nghiệm 1",
      steps: [
        { id: "st2", title: "Hòa tan", text: "Cho H2SO4 đặc vào ống nghiệm" },
        { id: "st3", title: "Quan sát", text: "Ghi nhận kết tủa" }
      ]
    }
  ]
};
const sampleLogs = {
  st2: { input_data: "2.5", input_unit: "mL", observation_text: "Tỏa nhiệt mạnh", explanation_text: "Tạo muối tan" }
};
const catalog = buildContextCatalog({
  experiment: sampleExp,
  logs: sampleLogs,
  calcText: "Hóa chất: H2SO4 1 M, 100 mL",
  highlight: { text: "H2SO4 đặc", label: "Đoạn bôi đen" }
});
assert.ok(catalog.some((c) => c.id === "calc"));
assert.ok(catalog.some((c) => c.id === "highlight"));
assert.ok(catalog.some((c) => c.id === "step:st2"));
assert.ok(catalog.some((c) => c.id === "section:sec1"));
assert.ok(catalog.some((c) => c.id === "exp:exp1"));

const autoIds = defaultSelectedIds(catalog, "st2");
assert.deepEqual(autoIds, ["step:st2", "calc"]);

// Part selection on step
const onlyObs = resolveContexts(catalog, ["step:st2"], { "step:st2": ["obs"] });
assert.equal(onlyObs.length, 1);
assert.match(onlyObs[0].text, /Tỏa nhiệt mạnh/);
assert.ok(!onlyObs[0].text.includes("Số liệu đã ghi"), "Không bao gồm phần chưa chọn");

// Deduplication: full section drops child steps
const deduped = resolveContexts(catalog, ["section:sec1", "step:st2", "calc"]);
assert.ok(deduped.some((c) => c.id === "section:sec1"));
assert.ok(!deduped.some((c) => c.id === "step:st2"), "Chọn cả section full thì bỏ step con");
assert.ok(deduped.some((c) => c.id === "calc"));

// Token estimate & block-level trimming
const est = estimateTokens(deduped);
assert.ok(est.tokens > 0 && est.chars > 0);
const trimmed = trimContextsByBudget(
  [{ id: "a", text: "a".repeat(300) }, { id: "b", text: "b".repeat(300) }],
  150
);
assert.equal(trimmed.kept.length, 1);
assert.equal(trimmed.dropped.length, 1);

// System instruction & suggestions
const sys = composeSystemInstruction(onlyObs, true);
assert.match(sys, /CẢNH BÁO AN TOÀN/);
assert.match(sys, /\\ce\{\.\.\.\}/);
assert.match(sys, /=== NGỮ CẢNH THÍ NGHIỆM ===/);
const sysNoCtx = composeSystemInstruction(onlyObs, false);
assert.ok(!sysNoCtx.includes("=== NGỮ CẢNH THÍ NGHIỆM ==="));
assert.equal(getQuickSuggestions(onlyObs).length, 4);
assert.equal(getQuickSuggestions([]).length, 4);

// 4. Attachments helpers
assert.equal(getMimeType({ name: "report.pdf", type: "" }), "application/pdf");
assert.equal(getMimeType({ name: "photo.jpg", type: "image/jpeg" }), "image/jpeg");
assert.equal(getMimeType({ name: "script.exe", type: "" }), "");
assert.ok(estimatePayloadBytes({ a: "hello" }) > 0);
assert.match(getAttachmentErrorMessage(new Error("ai/request-too-large")), /20 MB/);

console.log("✓ tests/ai-logic.test.mjs: all assertions passed!");
