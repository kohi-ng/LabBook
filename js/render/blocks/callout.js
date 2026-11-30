import { h } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

const TONE_LABELS = {
  info: "Thông tin",
  warn: "Lưu ý",
  note: "Ghi chú"
};

export function renderCalloutBlock(block) {
  const tone = ["info", "warn", "note"].includes(block.tone) ? block.tone : "note";
  const children = [];
  if (block.title) children.push(h("h3", { class: "callout-title", text: block.title }));
  else children.push(h("span", { class: "callout-label", text: TONE_LABELS[tone] }));
  children.push(renderRichText(block.body));
  return h("aside", {
    class: `content-block callout-block callout-${tone}`,
    "aria-label": block.title || TONE_LABELS[tone]
  }, ...children);
}
