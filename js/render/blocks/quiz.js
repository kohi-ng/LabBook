import { h, clear, svgIcon } from "../../ui/dom.js";
import { renderRichInline, renderRichText } from "../rich-text.js";

const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

export function renderQuizBlock(block, context = {}) {
  let selectedIndex = null;
  const root = h("section", { class: "content-block quiz-block" });

  function buildAskAIPrompt() {
    const optionsText = (Array.isArray(block.options) ? block.options : [])
      .map((opt, i) => `${OPTION_LABELS[i] || i + 1}. ${opt}`)
      .join("\n");
    const answerLetter = OPTION_LABELS[block.answerIndex] || String((block.answerIndex ?? 0) + 1);
    const picked = selectedIndex !== null
      ? `Mình vừa chọn phương án ${OPTION_LABELS[selectedIndex] || selectedIndex + 1}.`
      : "Mình đang phân vân chưa chọn đáp án.";
    return [
      "Hãy giải thích sâu hơn câu hỏi trắc nghiệm sau (phân tích vì sao đáp án đúng là chính xác và vì sao các phương án còn lại chưa đúng):",
      `Câu hỏi: ${block.question}`,
      optionsText,
      selectedIndex !== null ? `Đáp án đúng: ${answerLetter}` : "",
      picked
    ].filter(Boolean).join("\n");
  }

  function render() {
    clear(root);
    const askAIButton = context.canUseAI && typeof context.onAskAI === "function"
      ? h("button", {
        class: "quiz-ask-ai-button",
        type: "button",
        onClick: () => {
          context.onAskAI({ prompt: buildAskAIPrompt(), autoSend: true });
        }
      }, svgIcon("sparkles", { size: 15 }), h("span", { text: "Hỏi AI về câu này" }))
      : null;

    root.append(
      h("div", { class: "quiz-header" },
        h("span", { class: "quiz-badge", text: "Kiểm tra nhanh" }),
        askAIButton),
      h("div", { class: "quiz-question" }, renderRichText(block.question)),
      h("div", { class: "quiz-options", role: "group", "aria-label": "Các phương án trả lời" },
        ...(Array.isArray(block.options) ? block.options : []).map((option, index) => {
          const isCorrect = index === block.answerIndex;
          const isSelected = index === selectedIndex;
          const classes = ["quiz-option"];
          if (selectedIndex !== null && isCorrect) classes.push("is-correct");
          if (isSelected && !isCorrect) classes.push("is-incorrect");
          return h("button", {
            class: classes.join(" "),
            type: "button",
            disabled: selectedIndex !== null,
            "aria-pressed": String(isSelected),
            onClick: () => {
              selectedIndex = index;
              render();
            }
          },
          h("span", { class: "quiz-option-label", text: OPTION_LABELS[index] || String(index + 1) }),
          h("span", { class: "quiz-option-text" }, renderRichInline(option)));
        }))
    );

    if (selectedIndex !== null) {
      const correct = selectedIndex === block.answerIndex;
      root.append(h("p", {
        class: `quiz-feedback ${correct ? "quiz-feedback-correct" : "quiz-feedback-incorrect"}`,
        role: "status",
        text: correct ? "Chính xác!" : "Chưa chính xác — hãy xem giải thích bên dưới."
      }));
      if (block.explanation) {
        root.append(h("div", { class: "quiz-explanation" },
          h("h4", { text: "Giải thích chi tiết" }),
          renderRichText(block.explanation)));
      }
      root.append(h("div", { class: "quiz-footer-actions" },
        h("button", {
          class: "secondary-button quiz-reset",
          type: "button",
          text: "Làm lại câu này",
          onClick: () => {
            selectedIndex = null;
            render();
          }
        })));
    }
  }

  render();
  return root;
}
