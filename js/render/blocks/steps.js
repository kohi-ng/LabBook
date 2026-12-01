import { h, clear, svgIcon } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

const completedSteps = new Map();

function progressKey(block, context) {
  const unitId = context.unit?.id || "unit";
  const sectionId = context.section?.id || context.sectionIdx || 0;
  const blockId = block.id || context.blockIndex || 0;
  return `${unitId}:${sectionId}:${blockId}`;
}

function formatStepLabel(label, index) {
  if (label && String(label).trim()) return String(label).trim();
  return String(index + 1).padStart(2, "0");
}

export function renderStepsBlock(block, context = {}) {
  const items = Array.isArray(block.items) ? block.items : [];
  const key = progressKey(block, context);
  if (!completedSteps.has(key)) completedSteps.set(key, new Set());
  const done = completedSteps.get(key);
  const count = h("span", { class: "steps-progress", role: "status" });
  const barFill = h("span", { class: "steps-progress-bar-fill" });
  const barTrack = h("div", { class: "steps-progress-bar", "aria-hidden": "true" }, barFill);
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
    count.textContent = `Đã hoàn thành ${done.size}/${items.length}`;
    const pct = items.length ? Math.round((done.size / items.length) * 100) : 0;
    barFill.style.width = `${pct}%`;
    reset.disabled = done.size === 0;
    items.forEach((item, index) => {
      const completed = done.has(index);
      const stepNum = formatStepLabel(item.label, index);
      const toggle = () => {
        if (completed) done.delete(index);
        else done.add(index);
        renderItems(index);
      };
      const badge = completed
        ? svgIcon("check", { size: 15 })
        : stepNum;
      const row = h("li", {
        class: `steps-item${completed ? " is-complete" : ""}`,
        onClick: event => {
          if (event.target instanceof Element && event.target.closest("a, button")) return;
          toggle();
        }
      },
      h("div", { class: "steps-rail-col" },
        h("button", {
          class: "steps-toggle",
          type: "button",
          "aria-pressed": String(completed),
          "aria-label": `${item.label || `Bước ${index + 1}`}: ${item.text || ""}`,
          onClick: event => {
            event.stopPropagation();
            toggle();
          }
        }, h("span", { class: "steps-number", "aria-hidden": "true" }, badge))),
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
      h("div", { class: "steps-header-info" },
        h("h3", { text: block.title || "Các bước thực hiện" }),
        count),
      reset),
    barTrack,
    list);
}
