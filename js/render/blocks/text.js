import { h } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

export function renderTextBlock(block) {
  return h("div", { class: "content-block text-block" }, renderRichText(block.body));
}
