import { h, svgIcon } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

const TONE_LABELS = {
  info: "Thông tin",
  warn: "Lưu ý",
  note: "Ghi chú"
};

export function renderCalloutBlock(block) {
  const tone = ["info", "warn", "note"].includes(block.tone) ? block.tone : "note";
  const head = h("div", { class: "callout-header" },
    h("span", { class: "callout-icon", "aria-hidden": "true" }, svgIcon(tone, { size: 17 })),
    block.title
      ? h("h3", { class: "callout-title", text: block.title })
      : h("span", { class: "callout-label", text: TONE_LABELS[tone] }));
  return h("aside", {
    class: `content-block callout-block callout-${tone}`,
    "aria-label": block.title || TONE_LABELS[tone]
  },
  head,
  h("div", { class: "callout-body" }, renderRichText(block.body)));
}
