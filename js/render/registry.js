import { h } from "../ui/dom.js";
import { renderTextBlock } from "./blocks/text.js";
import { renderCalloutBlock } from "./blocks/callout.js";
import { renderFormulaBlock } from "./blocks/formula.js";
import { renderStepsBlock } from "./blocks/steps.js";
import { renderQuizBlock } from "./blocks/quiz.js";
import { renderImageBlock } from "./blocks/image.js";
import { renderQaRevealBlock } from "./blocks/qa-reveal.js";
import { renderTabsGroupBlock } from "./blocks/tabs-group.js";
import { renderKeyPointsBlock } from "./blocks/key-points.js";
import { renderFallbackBlock } from "./blocks/fallback.js";

const renderers = new Map();

export function registerBlock(type, renderFn) {
  if (typeof type !== "string" || !type.trim()) {
    throw new TypeError("Loại block phải là chuỗi không rỗng.");
  }
  if (typeof renderFn !== "function") {
    throw new TypeError(`Trình hiển thị block "${type}" phải là một hàm.`);
  }
  renderers.set(type, renderFn);
}

export function listRegisteredBlocks() {
  return [...renderers.keys()];
}

export function renderBlock(block, context = {}) {
  const type = typeof block?.type === "string" ? block.type : "";
  const renderer = renderers.get(type);
  if (!renderer) return renderFallbackBlock(block);
  try {
    return renderer(block, context);
  } catch (error) {
    console.error(`Không thể hiển thị block "${type}".`, error);
    return h("aside", {
      class: "content-block fallback-block render-error",
      role: "alert",
      text: `Không thể hiển thị khối ${type}. Hãy kiểm tra lại nội dung.`
    });
  }
}

registerBlock("text", renderTextBlock);
registerBlock("callout", renderCalloutBlock);
registerBlock("formula", renderFormulaBlock);
registerBlock("steps", renderStepsBlock);
registerBlock("quiz", renderQuizBlock);
registerBlock("image", renderImageBlock);
registerBlock("qa_reveal", renderQaRevealBlock);
registerBlock("tabs_group", renderTabsGroupBlock);
registerBlock("key_points", renderKeyPointsBlock);
