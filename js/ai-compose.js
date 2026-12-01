// ============ AI Compose cho trang Kế hoạch ============
// Dùng chung js/ai/client.js, js/ai/models.js, js/ai/params.js (không còn trùng danh sách model).
import { flatten, secTagSp } from "./plan-logic.js";
import { esc, openModal, richHtml, renderMath } from "./utils.js";
import { MODELS, getModelLabel, shortName } from "./ai/models.js";
import {
  THINKING_LEVELS,
  OUTPUT_CHOICES,
  readSettings,
  saveSettings,
  paramsFor,
  resetModelTuning
} from "./ai/params.js";
import { generateOnce, getAiErrorMessage } from "./ai/client.js";
import { isAiConfigured } from "./ai/config.js";

const DRAFT_PREFIX = "labmana_ai_draft_";
const UNDO_PREFIX = "labmana_ai_undo_";

const FORMAT_INSTRUCTION = [
  "Bạn là trợ lý soạn thảo SOP thí nghiệm hóa học LabMana. Viết chính xác, thực tế, rõ ràng và bám sát ngữ cảnh được cung cấp.",
  "ĐỊNH DẠNG BẮT BUỘC TƯƠNG THÍCH VỚI BỘ HIỂN THỊ LABMANA:",
  "Cấm tiêu đề Markdown bằng dấu thăng #, ##, ###, ####, ##### hoặc ###### ở đầu dòng. Thay tiêu đề bằng *Tiêu đề mục*.",
  "Không dùng **hai dấu sao**. Chỉ dùng một cặp dấu sao *in đậm*.",
  "Cú pháp hỗ trợ: *in đậm*; dòng danh sách bắt đầu bằng '- '; bảng Markdown chuẩn dạng | Cột 1 | Cột 2 | với hàng phân cách | --- | --- |; công thức hóa học trong $...$ hoặc $\\ce{H2SO4}$.",
  "Không dùng code fence, HTML, blockquote hoặc cú pháp Markdown khác. Giữ nguyên dấu $, dấu gạch đứng của bảng và dấu gạch đầu dòng.",
  "Không tự đặt tiêu đề tổng quát, lời dẫn nhập hoặc kết luận hình thức; đi thẳng vào nội dung cần thiết. Chỉ xuất nội dung SOP hoàn chỉnh."
].join("\n");

function cleanOutput(value) {
  let text = String(value || "").trim()
    .replace(/^\s*```(?:markdown|md|text)?\s*\r?\n?/i, "")
    .replace(/\r?\n?\s*```\s*$/i, "")
    .trim();
  text = text.replace(/^#{1,6}\s+(.+?)\s*#*\s*$/gm, "*$1*");
  text = text.replace(/\*\*(.+?)\*\*/gs, "*$1*");
  return text.trim();
}

function contextFor(experiment, stepId, currentText) {
  const flat = flatten(experiment);
  const found = flat.find((item) => item.step.id === stepId);
  if (!found) return "";
  const preparation = found.sec.steps[0];
  return [
    `Tên bài: ${experiment.title || "(chưa đặt tên)"}`,
    `Thí nghiệm hiện tại: ${secTagSp(found.si)} — ${found.sec.section_name || "(chưa đặt tên)"}`,
    `Tiêu đề bước đang thao tác: ${found.label} ${found.step.title || "(chưa có tiêu đề)"}`,
    `Nội dung bước chuẩn bị (${found.si}.1):\n${preparation?.text || "(trống)"}`,
    `Nội dung hiện có trong ô bước ${found.label}:\n${currentText || "(trống)"}`
  ].join("\n\n");
}

export async function openAICompose({ experiment, stepId, textarea, onApply }) {
  if (!experiment || !stepId || !textarea) return;
  const storageKey = DRAFT_PREFIX + stepId;
  const undoKey = UNDO_PREFIX + stepId;
  let settings = readSettings();
  let configError = isAiConfigured() ? "" : "Chưa cấu hình AI. Xem Cài đặt → AI hoặc SETUP_AI.md.";

  const selectionStart = textarea.selectionStart ?? textarea.value.length;
  const selectionEnd = textarea.selectionEnd ?? selectionStart;
  let draft = "";
  let prevBackup = "";
  try {
    draft = sessionStorage.getItem(storageKey) || "";
    prevBackup = sessionStorage.getItem(undoKey) || "";
  } catch { /* sessionStorage unavailable */ }

  let popOpen = false;
  let advOpen = false;
  let controller = null;

  const node = document.createElement("div");
  node.className = "ai-compose-modal";
  node.innerHTML = `
    <label class="lbl">Yêu cầu soạn thảo<textarea class="inp ai-compose-prompt" data-role="prompt" rows="3" placeholder="Mô tả nội dung cần soạn…"></textarea></label>
    <div class="ai-compose-modelbar">
      <button type="button" class="ai-compose-model-trigger" data-role="model-toggle" aria-haspopup="true" aria-expanded="false">
        <span data-role="model-current">${esc(shortName(settings.modelId))}</span>
        <span class="chev" aria-hidden="true"></span>
      </button>
      <button type="button" class="ai-compose-generate" data-role="generate">Tạo nội dung</button>
    </div>
    <div class="ai-compose-popover" data-role="compose-popover" hidden></div>
    <div class="ai-compose-status" data-role="status">${esc(configError)}</div>
    <section class="ai-compose-preview" data-role="preview" ${draft ? "" : "hidden"}>
      <div class="ai-compose-preview-head">
        <div class="ai-compose-preview-tabs">
          <button type="button" class="ai-compose-tab on" data-tab="rendered">Xem hiển thị</button>
          <button type="button" class="ai-compose-tab" data-tab="source">Mã nguồn</button>
        </div>
        ${prevBackup ? `<button type="button" class="link-btn" data-role="undo-replace">Hoàn tác thay thế</button>` : ""}
      </div>
      <div class="ai-compose-rendered" data-role="rendered"></div>
      <textarea class="ai-compose-source" data-role="source" spellcheck="false" hidden></textarea>
      <div class="ai-compose-preview-actions">
        <button type="button" data-role="regenerate">Tạo lại</button>
        <button type="button" data-role="insert">Chèn vào con trỏ</button>
        <button type="button" class="primary" data-role="replace">Xác nhận thay thế</button>
      </div>
    </section>`;

  const status = node.querySelector('[data-role="status"]');
  const preview = node.querySelector('[data-role="preview"]');
  const rendered = node.querySelector('[data-role="rendered"]');
  const source = node.querySelector('[data-role="source"]');
  const generate = node.querySelector('[data-role="generate"]');
  const popover = node.querySelector('[data-role="compose-popover"]');
  const modelTrigger = node.querySelector('[data-role="model-toggle"]');
  const prompt = node.querySelector('[data-role="prompt"]');

  const saveDraft = (text) => { try { sessionStorage.setItem(storageKey, text); } catch { /* ignore */ } };
  const setStatus = (text, error = false) => {
    status.textContent = text;
    status.classList.toggle("ai-compose-error", error);
  };
  const renderDraft = () => {
    rendered.innerHTML = richHtml(draft) || '<span class="muted">(chưa có nội dung)</span>';
    renderMath(rendered);
    source.value = draft;
  };
  const setPreviewTab = (tab) => {
    node.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    rendered.hidden = tab !== "rendered";
    source.hidden = tab !== "source";
    if (tab === "rendered") renderDraft();
    else source.focus();
  };
  if (draft) renderDraft();

  const renderPopover = () => {
    popover.hidden = !popOpen;
    modelTrigger.setAttribute("aria-expanded", String(popOpen));
    modelTrigger.querySelector('[data-role="model-current"]').textContent = shortName(settings.modelId);
    if (!popOpen) return;

    const mainModels = MODELS.filter((m) => m.group === "Chat đa phương thức");
    const legacyModels = MODELS.filter((m) => m.group === "Cũ");
    const p = paramsFor(settings.modelId, settings);
    const optHtml = (m) => `<button type="button" class="ai-opt ${m.id === settings.modelId ? "on" : ""}" data-role="model-option" data-val="${esc(m.id)}">
      <span class="ai-opt-meta"><span>${esc(m.label)}</span><span class="ai-opt-note">${esc(m.note)}</span></span>
      <i>${m.id === settings.modelId ? "✓" : ""}</i>
    </button>`;

    popover.innerHTML = `
      <div class="ai-pop-h">Mô hình</div>
      ${mainModels.map(optHtml).join("")}
      ${settings.customModelId ? optHtml({ id: settings.customModelId, label: settings.customModelId, note: "Tùy chỉnh" }) : ""}
      <details class="ai-legacy"><summary>Model cũ (${legacyModels.length})</summary>${legacyModels.map(optHtml).join("")}</details>
      <div class="ai-pop-sep"></div>
      <button type="button" class="ai-adv-btn" data-role="advanced-toggle" aria-expanded="${advOpen}"><span>Tinh chỉnh sâu</span><span class="chev" aria-hidden="true"></span></button>
      ${advOpen ? `<div class="ai-adv">
        <div class="ai-adv-title">Cài đặt cho <b>${esc(getModelLabel(settings.modelId))}</b></div>
        <div class="ai-field">
          <div class="ai-field-h"><span>Mức suy luận</span><em>${THINKING_LEVELS.find(([v]) => v === settings.thinkingLevel)?.[1] || "Tự động"}</em></div>
          <div class="ai-chips">${THINKING_LEVELS.map(([v, l]) => `<button type="button" class="ai-chip ${settings.thinkingLevel === v ? "on" : ""}" data-tune="thinkingLevel" data-val="${v}">${esc(l)}</button>`).join("")}</div>
        </div>
        <div class="ai-field">
          <div class="ai-field-h"><span>Độ dài tối đa</span><em>${p.maxOutputTokens.toLocaleString("vi-VN")} tokens</em></div>
          <div class="ai-chips">${OUTPUT_CHOICES.map((n) => `<button type="button" class="ai-chip ${settings.maxOutputTokens === n ? "on" : ""}" data-tune="maxOutputTokens" data-val="${n}">${n.toLocaleString("vi-VN")}</button>`).join("")}</div>
        </div>
        <div class="ai-pop-foot"><button type="button" class="link-btn" data-role="tuning-reset">Mặc định</button></div>
      </div>` : ""}`;
  };

  const run = async () => {
    if (controller) {
      controller.abort();
      setStatus("Đang dừng…");
      return;
    }
    const promptText = prompt.value.trim();
    if (!promptText) { setStatus("Hãy nhập yêu cầu soạn thảo trước.", true); prompt.focus(); return; }

    controller = new AbortController();
    generate.textContent = "Dừng";
    setStatus("Đang soạn thảo bằng Gemini…");
    preview.hidden = false;
    draft = "";
    renderDraft();

    try {
      const ctx = contextFor(experiment, stepId, textarea.value);
      const userText = [ctx ? "NGỮ CẢNH BÀI THÍ NGHIỆM:\n" + ctx : "", "YÊU CẦU SOẠN THẢO:\n" + promptText].filter(Boolean).join("\n\n");
      const p = paramsFor(settings.modelId, settings);
      const res = await generateOnce({
        modelId: settings.modelId,
        prompt: userText,
        systemInstruction: FORMAT_INSTRUCTION,
        params: p,
        signal: controller.signal,
        onDelta(delta) {
          draft += delta;
          rendered.innerHTML = richHtml(draft);
        },
        onRetry(failedLabel, nextLabel) {
          draft = "";
          setStatus(`${failedLabel} bận, đang chuyển sang ${nextLabel}…`);
        }
      });
      draft = cleanOutput(res.text || draft);
      saveDraft(draft);
      renderDraft();
      setPreviewTab("rendered");
      setStatus(res.cancelled ? "Đã dừng soạn thảo." : (res.note || `Đã tạo bằng ${getModelLabel(res.modelId)} · Bản nháp lưu trong phiên.`));
    } catch (err) {
      setStatus(getAiErrorMessage(err), true);
    } finally {
      controller = null;
      generate.textContent = "Tạo nội dung";
    }
  };

  const apply = (mode) => {
    if (!draft) return;
    let next = draft;
    if (mode === "replace") {
      try { sessionStorage.setItem(undoKey, textarea.value); } catch { /* ignore */ }
    } else if (mode === "insert") {
      const value = textarea.value;
      const start = Math.min(selectionStart, value.length);
      const end = Math.min(selectionEnd, value.length);
      const before = value.slice(0, start);
      const after = value.slice(end);
      next = before + (before && !before.endsWith("\n") ? "\n" : "") + draft + (after && !after.startsWith("\n") ? "\n" : "") + after;
    }
    onApply(next, mode);
    saveDraft(draft);
    node.__closeModal?.("applied");
  };

  openModal({
    title: "AI Compose",
    node,
    buttons: [{ label: "Đóng", value: null }],
    onMount(body, controls) {
      const close = controls.close;
      node.addEventListener("click", (event) => {
        const b = event.target.closest("button");
        if (!b) return;
        if (b.dataset.tab) return setPreviewTab(b.dataset.tab);
        if (b.dataset.role === "model-toggle") { popOpen = !popOpen; renderPopover(); return; }
        if (b.dataset.role === "model-option") { settings = saveSettings({ modelId: b.dataset.val }); popOpen = false; renderPopover(); return; }
        if (b.dataset.role === "advanced-toggle") { advOpen = !advOpen; renderPopover(); return; }
        if (b.dataset.tune) {
          const key = b.dataset.tune;
          const val = key === "thinkingLevel" ? b.dataset.val : Number(b.dataset.val);
          settings = saveSettings({ [key]: val });
          renderPopover();
          return;
        }
        if (b.dataset.role === "tuning-reset") {
          resetModelTuning();
          settings = saveSettings({ thinkingLevel: "", maxOutputTokens: 8192 });
          renderPopover();
          return;
        }
        if (b.dataset.role === "undo-replace" && prevBackup) {
          onApply(prevBackup, "undo");
          try { sessionStorage.removeItem(undoKey); } catch { /* ignore */ }
          node.__closeModal?.("undo");
          return;
        }
        if (b.dataset.role === "generate" || b.dataset.role === "regenerate") return run();
        if (b.dataset.role === "insert") return apply("insert");
        if (b.dataset.role === "replace") return apply("replace");
      });
      node.addEventListener("input", (event) => {
        if (event.target.matches('[data-role="source"]')) {
          draft = event.target.value;
          saveDraft(draft);
        }
      });
      prompt.focus();
      renderPopover();
      if (draft) {
        preview.hidden = false;
        setPreviewTab("rendered");
        setStatus("Đã khôi phục bản nháp AI của bước này từ phiên làm việc.");
      }
      if (configError) setStatus(configError, true);
      node.__closeModal = close;
    }
  }).catch?.(() => {});
}
