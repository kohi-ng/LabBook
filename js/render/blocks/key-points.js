import { h } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

export function renderKeyPointsBlock(block) {
  const items = Array.isArray(block.items) ? block.items : [];
  const grid = h("div", { class: "key-points-grid" },
    ...items.map((item, index) => h("article", { class: "key-point-card" },
      h("div", { class: "key-point-head" },
        h("span", {
          class: "key-point-badge",
          text: item.badge || String(index + 1).padStart(2, "0")
        }),
        h("h4", { class: "key-point-heading", text: item.heading || "" })),
      h("div", { class: "key-point-body" }, renderRichText(item.text || "")))));

  return h("section", { class: "content-block key-points-block" },
    block.title ? h("h3", { class: "key-points-title", text: block.title }) : null,
    grid);
}
