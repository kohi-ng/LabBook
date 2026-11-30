import { h } from "../../ui/dom.js";

export function renderFallbackBlock(block = {}) {
  const type = String(block.type || "không xác định");
  return h("aside", {
    class: "content-block fallback-block",
    role: "note",
    text: `Khối ${type} thuộc phiên bản nâng cao — chưa kích hoạt ở v1.`
  });
}
