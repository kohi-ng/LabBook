import { h } from "../../ui/dom.js";
import { copyTextToClipboard } from "../clipboard.js";
import { renderRichText } from "../rich-text.js";

export function renderFormulaBlock(block) {
  const formula = renderRichText(`$$\n${block.latex}\n$$`, { className: "formula-content" });
  const children = [
    h("div", { class: "formula-toolbar" },
      h("button", {
        class: "secondary-button formula-copy-button",
        type: "button",
        text: "Sao chép LaTeX",
        onClick: () => { void copyTextToClipboard(block.latex, "Đã sao chép LaTeX."); }
      })),
    h("div", { class: "formula-scroll", tabindex: "0", "aria-label": "Công thức có thể cuộn ngang" }, formula)
  ];
  if (block.caption) children.push(h("p", { class: "formula-caption", text: block.caption }));
  return h("figure", { class: "content-block formula-block" }, ...children);
}
