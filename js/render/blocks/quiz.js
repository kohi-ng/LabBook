import { h, clear } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

const OPTION_LABELS = ["A", "B", "C", "D"];

export function renderQuizBlock(block) {
  let selectedIndex = null;
  const root = h("section", { class: "content-block quiz-block" });

  function render() {
    clear(root);
    root.append(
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
          h("span", { class: "quiz-option-text", text: option }));
        }))
    );

    if (selectedIndex !== null) {
      const correct = selectedIndex === block.answerIndex;
      root.append(h("p", {
        class: `quiz-feedback ${correct ? "quiz-feedback-correct" : "quiz-feedback-incorrect"}`,
        role: "status",
        text: correct ? "Đúng!" : "Chưa chính xác."
      }));
      if (block.explanation) {
        root.append(h("div", { class: "quiz-explanation" },
          h("h4", { text: "Giải thích" }),
          renderRichText(block.explanation)));
      }
      root.append(h("button", {
        class: "secondary-button quiz-reset",
        type: "button",
        text: "Làm lại câu này",
        onClick: () => {
          selectedIndex = null;
          render();
        }
      }));
    }
  }

  render();
  return root;
}
