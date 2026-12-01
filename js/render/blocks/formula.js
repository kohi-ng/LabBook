import { h, svgIcon } from "../../ui/dom.js";
import { copyTextToClipboard } from "../clipboard.js";
import { renderRichText } from "../rich-text.js";

export function renderFormulaBlock(block) {
  const formula = renderRichText(`$$\n${block.latex}\n$$`, { className: "formula-content" });
  const header = h("div", { class: "formula-header" },
    h("span", {
      class: "formula-header-label",
      text: block.caption || "Công thức"
    }),
    h("button", {
      class: "secondary-button formula-copy-button",
      type: "button",
      onClick: () => { void copyTextToClipboard(block.latex, "Đã sao chép LaTeX."); }
    }, svgIcon("copy", { size: 14 }), h("span", { text: "Sao chép LaTeX" })));
  return h("figure", { class: "content-block formula-block" },
    header,
    h("div", {
      class: "formula-scroll",
      tabindex: "0",
      "aria-label": "Công thức có thể cuộn ngang"
    }, formula));
}
