import { h, clear } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

const completedSteps = new Map();

function progressKey(block, context) {
  const unitId = context.unit?.id || "unit";
  const sectionId = context.section?.id || context.sectionIdx || 0;
  const blockId = block.id || context.blockIndex || 0;
  return `${unitId}:${sectionId}:${blockId}`;
}

export function renderStepsBlock(block, context = {}) {
  const items = Array.isArray(block.items) ? block.items : [];
  const key = progressKey(block, context);
  if (!completedSteps.has(key)) completedSteps.set(key, new Set());
  const done = completedSteps.get(key);
  const count = h("span", { class: "steps-progress", role: "status" });
  const list = h("ol", { class: "steps-list" });
  const reset = h("button", {
    class: "secondary-button steps-reset",
    type: "button",
    text: "Đặt lại",
    onClick: () => {
      done.clear();
      renderItems();
    }
  });

  function renderItems(focusIndex = null) {
    clear(list);
    count.textContent = `Đã xong ${done.size}/${items.length}`;
    reset.disabled = done.size === 0;
    items.forEach((item, index) => {
      const completed = done.has(index);
      const toggle = () => {
        if (completed) done.delete(index);
        else done.add(index);
        renderItems(index);
      };
      const row = h("li", {
        class: `steps-item${completed ? " is-complete" : ""}`,
        onClick: event => {
          if (event.target instanceof Element && event.target.closest("a, button")) return;
          toggle();
        }
      },
      h("button", {
        class: "steps-toggle",
        type: "button",
        "aria-pressed": String(completed),
        "aria-label": `${item.label || `Bước ${index + 1}`}: ${item.text || ""}`,
        onClick: event => {
          event.stopPropagation();
          toggle();
        }
      }, h("span", { class: "steps-number", text: item.label || String(index + 1), "aria-hidden": "true" })),
      h("div", { class: "steps-content" },
        renderRichText(item.text),
        item.note ? h("p", { class: "steps-note", text: item.note }) : null));
      list.append(row);
    });
    if (focusIndex !== null) list.children[focusIndex]?.querySelector(".steps-toggle")?.focus();
  }

  renderItems();
  return h("section", { class: "content-block steps-block" },
    h("div", { class: "steps-header" },
      h("div", {},
        h("h3", { text: block.title || "Các bước" }),
        count),
      reset),
    list);
}
