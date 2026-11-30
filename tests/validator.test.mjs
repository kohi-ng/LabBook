import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_UNIT_BYTES } from "../js/config/constants.js";
import { validateUnit } from "../js/schema/validator.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const examples = [
  "examples/hpt-c02-u01.json",
  "examples/hvc-c01-u01.json"
].map(relativePath => JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf8")));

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

const normalizedDefaults = clone(examples[0]);
delete normalizedDefaults.status;
delete normalizedDefaults.tags;
delete normalizedDefaults.order;
const defaultsResult = validateUnit(normalizedDefaults);
assert.equal(defaultsResult.ok, true);
assert.equal(defaultsResult.normalized.status, "draft");
assert.deepEqual(defaultsResult.normalized.tags, []);
assert.equal(defaultsResult.normalized.order, 0);
assert.equal(defaultsResult.bytes, new TextEncoder().encode(JSON.stringify(defaultsResult.normalized)).length);

const firestoreUnit = clone(examples[0]);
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
  const unit = clone(examples[0]);
  mutated(unit);
  const result = validateUnit(unit);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.path === "schemaVersion"));
}

const emptySections = clone(examples[0]);
emptySections.sections = [];
assert.ok(validateUnit(emptySections).errors.some(error => error.path === "sections"));

const duplicateSections = clone(examples[0]);
duplicateSections.sections[1].id = duplicateSections.sections[0].id;
assert.ok(validateUnit(duplicateSections).errors.some(error => error.path === "sections[1].id"));

const badQuiz = clone(examples[0]);
const quiz = badQuiz.sections[2].blocks[0];
quiz.answerIndex = quiz.options.length;
const quizResult = validateUnit(badQuiz);
assert.equal(quizResult.ok, false);
assert.ok(quizResult.errors.some(error => error.path === "sections[2].blocks[0].answerIndex"));

for (const src of ["javascript:alert(1)", "data:image/png;base64,abc", "vbscript:msgbox(1)", "/absolute.png"]) {
  const unit = clone(examples[0]);
  unit.sections[0].blocks.push({ type: "image", src, alt: "Ảnh" });
  const result = validateUnit(unit);
  assert.equal(result.ok, false, `image src unexpectedly accepted: ${src}`);
  assert.ok(result.errors.some(error => error.path === blockPath(2) + ".src"));
}
for (const src of ["https://example.test/image.png", "images/chemistry.png", "./images/chemistry.png"]) {
  const unit = clone(examples[0]);
  unit.sections[0].blocks.push({ type: "image", src, alt: "Ảnh" });
  assert.equal(validateUnit(unit).ok, true, `safe image src rejected: ${src}`);
}

const oversized = clone(examples[0]);
oversized.sections[0].blocks[0].body = "a".repeat(MAX_UNIT_BYTES + 32);
const oversizedResult = validateUnit(oversized);
assert.equal(oversizedResult.ok, false);
assert.ok(oversizedResult.bytes > MAX_UNIT_BYTES);
assert.ok(oversizedResult.errors.some(error =>
  error.path === "$" && error.message.includes(String(MAX_UNIT_BYTES))
));

const futureFeatures = clone(examples[0]);
futureFeatures.mode = "cyberbook";
futureFeatures.ext.agenticConfig = { enabled: true };
futureFeatures.sections[0].blocks.push({ type: "boolean_gate", prompt: "future" });
const futureResult = validateUnit(futureFeatures);
assert.equal(futureResult.ok, true, JSON.stringify(futureResult.errors));
assert.ok(futureResult.warnings.some(warning => warning.path === "mode"));
assert.ok(futureResult.warnings.some(warning => warning.path === blockPath(2) + ".type"));
assert.deepEqual(futureResult.normalized.ext.agenticConfig, { enabled: true });

console.log("Validator tests passed");
