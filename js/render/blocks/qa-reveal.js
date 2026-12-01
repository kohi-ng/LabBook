import { clear, h, svgIcon } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

export function renderQaRevealBlock(block, context = {}) {
  const revealed = {
    hint: false,
    shortAnswer: false,
    detail: false
  };

  const root = h("section", { class: "content-block qa-reveal-block" });
  const layersHost = h("div", { class: "qa-reveal-layers" });
  const actionsBar = h("div", { class: "qa-reveal-actions", role: "group", "aria-label": "Mở từng lớp kiến thức" });

  function toggleLayer(key) {
    revealed[key] = !revealed[key];
    renderControls();
    renderLayers();
  }

  function makeToggleButton(key, label) {
    const active = revealed[key];
    return h("button", {
      class: `qa-toggle-chip${active ? " is-open" : ""}`,
      type: "button",
      "aria-pressed": String(active),
      text: active ? `Ẩn ${label.toLowerCase()}` : label,
      onClick: () => toggleLayer(key)
    });
  }

  function renderControls() {
    clear(actionsBar);
    if (block.hint) actionsBar.append(makeToggleButton("hint", "Gợi ý"));
    actionsBar.append(makeToggleButton("shortAnswer", "Trả lời nhanh"));
    if (block.detail) actionsBar.append(makeToggleButton("detail", "Giải thích chi tiết"));

    if (context.canUseAI && typeof context.onAskAI === "function") {
      actionsBar.append(h("button", {
        class: "qa-ask-ai-button",
        type: "button",
        onClick: () => {
          const prompt = [
            "Hãy hướng dẫn mình hiểu sâu hơn câu hỏi sau (giải thích bản chất và lưu ý các lỗi sai dễ gặp):",
            `Câu hỏi: ${block.question}`,
            block.shortAnswer ? `Đáp án tham khảo: ${block.shortAnswer}` : ""
          ].filter(Boolean).join("\n");
          context.onAskAI({ prompt, autoSend: true });
        }
      },
      svgIcon("sparkles", { size: 15 }),
      h("span", { text: "Hỏi AI thêm" })));
    }
  }

  function renderLayers() {
    clear(layersHost);
    if (block.hint && revealed.hint) {
      layersHost.append(h("div", { class: "qa-layer qa-layer-hint" },
        h("span", { class: "qa-layer-title", text: "Gợi ý tư duy" }),
        renderRichText(block.hint)));
    }
    if (revealed.shortAnswer) {
      layersHost.append(h("div", { class: "qa-layer qa-layer-short" },
        h("span", { class: "qa-layer-title", text: "Trả lời nhanh" }),
        renderRichText(block.shortAnswer)));
    }
    if (block.detail && revealed.detail) {
      layersHost.append(h("div", { class: "qa-layer qa-layer-detail" },
        h("span", { class: "qa-layer-title", text: "Giải thích chi tiết" }),
        renderRichText(block.detail)));
    }
  }

  renderControls();
  renderLayers();

  root.append(
    h("div", { class: "qa-reveal-header" },
      h("span", { class: "qa-reveal-badge", text: block.label || "Bài tập tự luận" })),
    h("div", { class: "qa-reveal-question" }, renderRichText(block.question)),
    actionsBar,
    layersHost
  );

  return root;
}
