import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_UNIT_BYTES } from "../js/config/constants.js";
import { validateUnit } from "../js/schema/validator.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exampleFiles = fs.readdirSync(path.join(ROOT, "examples"))
  .filter(name => name.endsWith(".json"))
  .sort();
assert.ok(exampleFiles.includes("hpt-c02-showcase.json"), "Thiếu bài mẫu hpt-c02-showcase.json");
const examples = exampleFiles
  .map(name => JSON.parse(fs.readFileSync(path.join(ROOT, "examples", name), "utf8")));
const baseExample = examples.find(item => item.id === "hpt-c02-u01");
assert.ok(baseExample, "Thiếu bài mẫu hpt-c02-u01.json");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function blockPath(blockIndex = 0, sectionIndex = 0) {
  return `sections[${sectionIndex}].blocks[${blockIndex}]`;
}

for (const example of examples) {
  const result = validateUnit(example);
  assert.equal(result.ok, true, `${example.id}: ${JSON.stringify(result.errors)}`);
  assert.deepEqual(result.errors, []);
  assert.ok(result.normalized);
  assert.equal(validateUnit(JSON.stringify(example)).ok, true);
}

const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schema/unit.v1.schema.json"), "utf8"));
assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
assert.equal(schema["x-maxBytes"], MAX_UNIT_BYTES);
const validatorSource = fs.readFileSync(path.join(ROOT, "js/schema/validator.js"), "utf8");
assert.deepEqual(
  [...validatorSource.matchAll(/from\s+["']([^"']+)["']/g)].map(match => match[1]),
  ["../config/constants.js"]
);

const normalizedDefaults = clone(baseExample);
delete normalizedDefaults.status;
delete normalizedDefaults.tags;
delete normalizedDefaults.order;
const defaultsResult = validateUnit(normalizedDefaults);
assert.equal(defaultsResult.ok, true);
assert.equal(defaultsResult.normalized.status, "draft");
assert.deepEqual(defaultsResult.normalized.tags, []);
assert.equal(defaultsResult.normalized.order, 0);
assert.equal(defaultsResult.bytes, new TextEncoder().encode(JSON.stringify(defaultsResult.normalized)).length);

const firestoreUnit = clone(baseExample);
firestoreUnit.updatedAt = { seconds: 1, nanoseconds: 0 };
firestoreUnit.updatedBy = "admin-uid";
const firestoreUnitResult = validateUnit(firestoreUnit);
assert.equal(firestoreUnitResult.ok, true);
assert.equal(Object.hasOwn(firestoreUnitResult.normalized, "updatedAt"), false);
assert.equal(Object.hasOwn(firestoreUnitResult.normalized, "updatedBy"), false);

const invalidJson = validateUnit("{ broken");
assert.equal(invalidJson.ok, false);
assert.equal(invalidJson.normalized, null);
assert.equal(invalidJson.errors[0].path, "$");
assert.equal(validateUnit("[]").normalized, null);

for (const mutated of [
  unit => { delete unit.schemaVersion; },
  unit => { unit.schemaVersion = 2; }
]) {
  const unit = clone(baseExample);
  mutated(unit);
  const result = validateUnit(unit);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.path === "schemaVersion"));
}

const emptySections = clone(baseExample);
emptySections.sections = [];
assert.ok(validateUnit(emptySections).errors.some(error => error.path === "sections"));

const duplicateSections = clone(baseExample);
duplicateSections.sections[1].id = duplicateSections.sections[0].id;
assert.ok(validateUnit(duplicateSections).errors.some(error => error.path === "sections[1].id"));

const badQuiz = clone(baseExample);
const quiz = badQuiz.sections[2].blocks[0];
quiz.answerIndex = quiz.options.length;
const quizResult = validateUnit(badQuiz);
assert.equal(quizResult.ok, false);
assert.ok(quizResult.errors.some(error => error.path === "sections[2].blocks[0].answerIndex"));

for (const src of ["javascript:alert(1)", "data:image/png;base64,abc", "vbscript:msgbox(1)", "/absolute.png"]) {
  const unit = clone(baseExample);
  unit.sections[0].blocks.push({ type: "image", src, alt: "Ảnh" });
  const result = validateUnit(unit);
  assert.equal(result.ok, false, `image src unexpectedly accepted: ${src}`);
  assert.ok(result.errors.some(error => error.path === blockPath(2) + ".src"));
}
for (const src of ["https://example.test/image.png", "images/chemistry.png", "./images/chemistry.png"]) {
  const unit = clone(baseExample);
  unit.sections[0].blocks.push({ type: "image", src, alt: "Ảnh" });
  assert.equal(validateUnit(unit).ok, true, `safe image src rejected: ${src}`);
}

const oversized = clone(baseExample);
oversized.sections[0].blocks[0].body = "a".repeat(MAX_UNIT_BYTES + 32);
const oversizedResult = validateUnit(oversized);
assert.equal(oversizedResult.ok, false);
assert.ok(oversizedResult.bytes > MAX_UNIT_BYTES);
assert.ok(oversizedResult.errors.some(error =>
  error.path === "$" && error.message.includes(String(MAX_UNIT_BYTES))
));

const futureFeatures = clone(baseExample);
futureFeatures.mode = "cyberbook";
futureFeatures.ext.agenticConfig = { enabled: true };
futureFeatures.sections[0].blocks.push({ type: "boolean_gate", prompt: "future" });
const futureResult = validateUnit(futureFeatures);
assert.equal(futureResult.ok, true, JSON.stringify(futureResult.errors));
assert.ok(futureResult.warnings.some(warning => warning.path === "mode"));
assert.ok(futureResult.warnings.some(warning => warning.path === blockPath(2) + ".type"));
assert.deepEqual(futureResult.normalized.ext.agenticConfig, { enabled: true });

// --- Tests cho 3 block mới (qa_reveal, tabs_group, key_points) ---
const showcaseBlocksUnit = clone(baseExample);
showcaseBlocksUnit.sections[0].blocks.push(
  {
    type: "qa_reveal",
    label: "Câu 1",
    question: "Tính pH dung dịch HCl $0{,}01\\text{ M}$.",
    hint: "Axit mạnh phân li hoàn toàn.",
    shortAnswer: "$\\text{pH} = 2$.",
    detail: "$[\\ce{H^+}] = 10^{-2}\\text{ M} \\Rightarrow \\text{pH} = -\\log(10^{-2}) = 2$."
  },
  {
    type: "tabs_group",
    title: "So sánh nhanh",
    tabs: [
      { label: "Bản chất", body: "Phản ứng trung hòa hoàn toàn.", note: "Nhớ tính thể tích tổng." },
      { label: "Ví dụ", body: "Chuẩn độ $\\ce{CH3COOH}$ bằng $\\ce{NaOH}$." }
    ]
  },
  {
    type: "key_points",
    title: "Điểm cốt lõi",
    items: [
      { badge: "01", heading: "Hệ đệm", text: "Chống lại sự thay đổi pH đột ngột." },
      { heading: "Điểm tương đương", text: "pH phụ thuộc vào muối tạo thành." }
    ]
  }
);
const showcaseBlocksResult = validateUnit(showcaseBlocksUnit);
assert.equal(showcaseBlocksResult.ok, true, JSON.stringify(showcaseBlocksResult.errors));
assert.equal(showcaseBlocksResult.warnings.length, 0);

// qa_reveal lỗi thiếu question / shortAnswer
const badQa = clone(baseExample);
badQa.sections[0].blocks.push({ type: "qa_reveal", question: "   ", shortAnswer: "" });
const badQaResult = validateUnit(badQa);
assert.equal(badQaResult.ok, false);
assert.ok(badQaResult.errors.some(e => e.path === blockPath(2) + ".question"));
assert.ok(badQaResult.errors.some(e => e.path === blockPath(2) + ".shortAnswer"));

// tabs_group lỗi < 2 tab hoặc thiếu label/body
const badTabsShort = clone(baseExample);
badTabsShort.sections[0].blocks.push({ type: "tabs_group", tabs: [{ label: "Một", body: "Nội dung" }] });
assert.equal(validateUnit(badTabsShort).ok, false);
assert.ok(validateUnit(badTabsShort).errors.some(e => e.path === blockPath(2) + ".tabs"));

const badTabsItem = clone(baseExample);
badTabsItem.sections[0].blocks.push({
  type: "tabs_group",
  tabs: [
    { label: "", body: 123 },
    { label: "Hai", body: "OK", extraProp: true }
  ]
});
const badTabsItemResult = validateUnit(badTabsItem);
assert.equal(badTabsItemResult.ok, false);
assert.ok(badTabsItemResult.errors.some(e => e.path === blockPath(2) + ".tabs[0].label"));
assert.ok(badTabsItemResult.errors.some(e => e.path === blockPath(2) + ".tabs[0].body"));
assert.ok(badTabsItemResult.errors.some(e => e.path === blockPath(2) + ".tabs[1].extraProp"));

// key_points lỗi mảng rỗng hoặc thiếu heading/text
const badPointsEmpty = clone(baseExample);
badPointsEmpty.sections[0].blocks.push({ type: "key_points", items: [] });
assert.equal(validateUnit(badPointsEmpty).ok, false);
assert.ok(validateUnit(badPointsEmpty).errors.some(e => e.path === blockPath(2) + ".items"));

const badPointsItem = clone(baseExample);
badPointsItem.sections[0].blocks.push({
  type: "key_points",
  items: [{ heading: " ", text: null }]
});
const badPointsItemResult = validateUnit(badPointsItem);
assert.equal(badPointsItemResult.ok, false);
assert.ok(badPointsItemResult.errors.some(e => e.path === blockPath(2) + ".items[0].heading"));
assert.ok(badPointsItemResult.errors.some(e => e.path === blockPath(2) + ".items[0].text"));

console.log("Validator tests passed");
