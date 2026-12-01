import assert from "node:assert/strict";
import { parseInline, parseMarkdown } from "../js/render/rich-text.js";
import { listRegisteredBlocks, registerBlock } from "../js/render/registry.js";

const inline = parseInline("**đậm** *nghiêng* `mã` $x + 1$ [liên kết](https://example.com) [xấu](javascript:alert(1))");
assert.deepEqual(
  inline.filter(token => token.type !== "text").map(token => token.type),
  ["bold", "italic", "code", "math", "link"]
);
assert.equal(inline.find(token => token.type === "link").href, "https://example.com");
assert.ok(inline.some(token => token.type === "text" && token.text.includes("javascript:")));

const blocks = parseMarkdown([
  "## Tiêu đề",
  "Đoạn **đậm** có $x$.",
  "",
  "- Một",
  "* Hai",
  "1. Trước",
  "2. Sau",
  "> Trích dẫn",
  "",
  "```js",
  "const answer = 42;",
  "```",
  "",
  "| Tên | Giá trị |",
  "| --- | ---: |",
  "| pH | 7 |",
  "",
  "$$",
  "a + b",
  "$$"
].join("\n"));

assert.deepEqual(blocks.map(block => block.type), [
  "heading",
  "paragraph",
  "unorderedList",
  "orderedList",
  "quote",
  "codeBlock",
  "table",
  "displayMath"
]);
assert.equal(blocks[5].code, "const answer = 42;");
assert.deepEqual(blocks[6].rows, [["pH", "7"]]);
assert.equal(blocks[7].text, "a + b");

assert.deepEqual(listRegisteredBlocks(), [
  "text",
  "callout",
  "formula",
  "steps",
  "quiz",
  "image",
  "qa_reveal",
  "tabs_group",
  "key_points"
]);
registerBlock("test_extension", () => null);
assert.ok(listRegisteredBlocks().includes("test_extension"));

console.log("Rich-text tests passed");
