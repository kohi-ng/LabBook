// ============ Giao diện Tab AI cho LabBook ============
// Streaming + Dừng + Tiếp tục, chip ngữ cảnh LabBook, đính kèm ảnh/PDF, lịch sử theo bài,
// gợi ý nhanh, hành động Sao chép / Tạo lại / Chèn vào Hiện tượng & Giải thích.
import { state, on } from "../store.js";
import { esc, richHtml, renderMath, toast, openModal } from "../utils.js";
import { normalizeExperiment } from "../plan-logic.js";
import * as sop from "../tabs/sop.js";
import * as calc from "../tabs/calc.js";
import { isAiConfigured, loadDirectConfig, getProvider, PROVIDERS } from "./config.js";
import { MODELS, getModelLabel, shortName, isValidModelId } from "./models.js";
import {
  THINKING_LEVELS,
  OUTPUT_CHOICES,
  MEMORY_CHOICES,
  readSettings,
  saveSettings,
  paramsFor,
  resetModelTuning
} from "./params.js";
import {
  streamMessage,
  estimateMessageRequestBytes,
  getAiErrorMessage
} from "./client.js";
import {
  MAX_REQUEST_BYTES,
  prepareAttachment,
  getAttachmentErrorMessage
} from "./attachments.js";
import {
  TOKEN_WARN_LIMIT,
  TOKEN_MAX_LIMIT,
  STEP_PART_DEFS,
  SECTION_MODE_DEFS,
  EXP_MODE_DEFS,
  buildContextCatalog,
  defaultSelectedIds,
  resolveContexts,
  estimateTokens,
  composeSystemInstruction,
  getQuickSuggestions
} from "./context.js";
import { readHistory, saveHistory, clearHistory } from "./history.js";

let root = null;
let el = {};
let settings = readSettings();
let messages = [];
let currentScopeId = "general";

let manualContextIds = null; // null = tự động theo bước đang xem + pha chế
let partSelections = {};
let pendingHighlight = null;
let pendingDraft = null;

let attachments = [];
let preparingFiles = false;
let attachmentGen = 0;

let activeController = null;
let popOpen = false;
let advOpen = false;
let attMenuOpen = false;
let framePending = false;
let frameId = null;

function activeScopeId() {
  if (state.activeRun?.exp_id) return `exp_${state.activeRun.exp_id}`;
  return "general";
}

function getNormalizedExp() {
  const raw = state.experiments.find((e) => e.id === state.activeRun?.exp_id);
  return raw ? normalizeExperiment(raw) : null;
}

function getCatalog() {
  return buildContextCatalog({
    experiment: getNormalizedExp(),
    logs: state.logs || {},
    calcText: calc.getContextText(),
    highlight: pendingHighlight,
    plannerDraft: pendingDraft
  });
}

function getEffectiveIds(catalog) {
  if (Array.isArray(manualContextIds)) {
    return manualContextIds.filter((id) => catalog.some((c) => c.id === id));
  }
  const stepId = sop.isExperimentOpen() ? sop.getSelection().stepId : null;
  const ids = defaultSelectedIds(catalog, stepId);
  if (pendingHighlight && catalog.some((c) => c.id === "highlight")) ids.push("highlight");
  if (pendingDraft && catalog.some((c) => c.id === "draft")) ids.push("draft");
  return ids;
}

function getActiveContexts() {
  const catalog = getCatalog();
  const ids = getEffectiveIds(catalog);
  const resolved = resolveContexts(catalog, ids, partSelections);
  const est = estimateTokens(resolved);
  return { catalog, ids, resolved, est, blocked: settings.includeContext && est.tokens > TOKEN_MAX_LIMIT };
}

function syncScopeHistory() {
  const nextScope = activeScopeId();
  if (nextScope !== currentScopeId) {
    currentScopeId = nextScope;
    messages = readHistory(currentScopeId);
  }
}

function setStatus(text = "", isError = false) {
  if (!el.status) return;
  el.status.textContent = text;
  el.status.classList.toggle("is-error", Boolean(isError));
}

function updateTopbar() {
  if (!el.topTitle) return;
  const exp = getNormalizedExp();
  el.topTitle.textContent = exp ? `AI · ${exp.title || "Bài thí nghiệm"}` : "AI · Trợ lý hóa học";
}

function updateBar() {
  if (!el.model) return;
  const streaming = Boolean(activeController);
  const { resolved } = getActiveContexts();
  const dotOn = settings.includeContext && resolved.length > 0;
  el.model.innerHTML = `<span class="ai-dot ${dotOn ? "on" : ""}" title="${dotOn ? "Đang chèn ngữ cảnh" : "Không chèn ngữ cảnh"}"></span><span>${esc(shortName(settings.modelId))}</span><span class="chev" aria-hidden="true"></span>`;
  el.model.setAttribute("aria-expanded", String(popOpen));
  el.input.disabled = streaming;
  el.attBtn.disabled = streaming || preparingFiles;
  el.send.disabled = preparingFiles || (!streaming && !el.input.value.trim() && attachments.length === 0);
  el.send.textContent = streaming ? "Dừng" : "Gửi";
  el.send.classList.toggle("is-stop", streaming);
  el.send.setAttribute("aria-label", streaming ? "Dừng câu trả lời" : "Gửi câu hỏi");
}

function renderContextBar() {
  if (!el.ctxBar) return;
  const { resolved, est, blocked } = getActiveContexts();
  const hasAny = resolved.length > 0 || attachments.length > 0;
  el.ctxBar.hidden = !hasAny;

  // Attachments
  if (attachments.length) {
    el.attList.hidden = false;
    el.attList.innerHTML = attachments.map((att, idx) => `
      <div class="ai-att-item">
        ${att.previewUrl ? `<img class="ai-att-thumb" src="${esc(att.previewUrl)}" alt="">` : ""}
        <span class="ai-att-name" title="${esc(att.name)}">${esc(att.name)}</span>
        <span class="ai-att-size">${Math.ceil(att.size / 1024)} KB</span>
        <button type="button" class="ai-att-rm" data-act="rm-att" data-idx="${idx}" aria-label="Bỏ tệp ${esc(att.name)}">×</button>
      </div>`).join("");
  } else {
    el.attList.hidden = true;
    el.attList.innerHTML = "";
  }

  // Context chips
  el.ctxChips.innerHTML = resolved.map((ctx) => {
    let partsHtml = "";
    if (ctx.kind === "step") {
      const chosen = Array.isArray(partSelections[ctx.id]) ? partSelections[ctx.id] : ["guide", "data", "obs", "exp"];
      partsHtml = `<details class="ai-ctx-parts"><summary>Phần</summary><div class="ai-ctx-parts-menu">${
        STEP_PART_DEFS.map(([k, lbl]) => `
          <label class="ai-ctx-part-opt"><input type="checkbox" data-act="ctx-part" data-id="${esc(ctx.id)}" data-part="${k}" ${chosen.includes(k) ? "checked" : ""}><span>${esc(lbl)}</span></label>
        `).join("")
      }</div></details>`;
    } else if (ctx.kind === "section" || ctx.kind === "exp") {
      const defs = ctx.kind === "section" ? SECTION_MODE_DEFS : EXP_MODE_DEFS;
      const curMode = partSelections[ctx.id] || "full";
      partsHtml = `<details class="ai-ctx-parts"><summary>${curMode === "full" ? "Đầy đủ" : defs[0][1]}</summary><div class="ai-ctx-parts-menu">${
        defs.map(([k, lbl]) => `
          <label class="ai-ctx-part-opt"><input type="radio" name="mode-${esc(ctx.id)}" data-act="ctx-mode" data-id="${esc(ctx.id)}" value="${k}" ${curMode === k ? "checked" : ""}><span>${esc(lbl)}</span></label>
        `).join("")
      }</div></details>`;
    }
    return `<div class="ai-ctx-chip">
      <span class="ai-ctx-chip-label" title="${esc(ctx.label)}">${esc(ctx.label)}</span>
      ${partsHtml}
      <button type="button" class="ai-ctx-chip-rm" data-act="rm-ctx" data-id="${esc(ctx.id)}" aria-label="Bỏ ${esc(ctx.label)}">×</button>
    </div>`;
  }).join("");

  // Token stats
  el.ctxStats.classList.toggle("is-warn", !blocked && est.tokens > TOKEN_WARN_LIMIT);
  el.ctxStats.classList.toggle("is-err", blocked);
  if (!resolved.length || !settings.includeContext) {
    el.ctxStats.textContent = "";
  } else if (blocked) {
    el.ctxStats.textContent = `${resolved.length} mục · khoảng ${est.tokens.toLocaleString("vi-VN")} token — vượt giới hạn, hãy bỏ bớt.`;
  } else {
    el.ctxStats.textContent = `${resolved.length} mục · khoảng ${est.tokens.toLocaleString("vi-VN")} token${est.tokens > TOKEN_WARN_LIMIT ? " — gần giới hạn" : ""}`;
  }
}

function renderMessageHtml(m, idx) {
  if (m.role === "user") {
    const filesHtml = Array.isArray(m.attachmentNames) && m.attachmentNames.length
      ? `<div class="ai-msg-files">${m.attachmentNames.map((n) => `<span>Tệp · ${esc(n)}</span>`).join(" · ")}</div>`
      : "";
    return `<article class="ai-msg user" data-idx="${idx}"><div class="ai-bubble">${esc(m.text).replace(/\n/g, "<br>")}${filesHtml}</div></article>`;
  }
  if (m.error) {
    return `<article class="ai-msg model error" data-idx="${idx}"><div class="ai-text">${esc(m.text)}</div></article>`;
  }
  const canInsertStep = sop.isExperimentOpen() && Boolean(sop.getSelection().stepId);
  const isLast = idx === messages.length - 1;
  const actionsHtml = !activeController && m.text.trim()
    ? `<div class="ai-msg-actions">
        <button type="button" class="ai-msg-action" data-act="copy-msg" data-idx="${idx}">Sao chép</button>
        ${isLast ? `<button type="button" class="ai-msg-action" data-act="regen-msg" data-idx="${idx}">Tạo lại</button>` : ""}
        ${canInsertStep ? `<button type="button" class="ai-msg-action" data-act="insert-obs" data-idx="${idx}">Chèn vào Hiện tượng</button>` : ""}
        ${canInsertStep ? `<button type="button" class="ai-msg-action" data-act="insert-exp" data-idx="${idx}">Chèn vào Giải thích &amp; PTPƯ</button>` : ""}
      </div>`
    : "";
  const truncHtml = m.truncated && !activeController
    ? `<div class="ai-truncated"><span>Câu trả lời bị cắt do giới hạn độ dài.</span><button type="button" class="link-btn" data-act="continue-msg">Tiếp tục</button></div>`
    : "";
  return `<article class="ai-msg model" data-idx="${idx}">
    <div class="ai-text">${richHtml(m.text)}${m.note ? `<div class="ai-note">${esc(m.note)}</div>` : ""}</div>
    ${truncHtml}
    ${actionsHtml}
  </article>`;
}

function renderMessages() {
  if (!el.list) return;
  if (!isAiConfigured()) {
    el.list.innerHTML = `<div class="ai-empty">
      <b>Chưa cấu hình AI</b>
      <span>Mở tab <b>Cài đặt → AI</b> để chọn nhà cung cấp hoặc xem hướng dẫn <code>SETUP_AI.md</code>. Các tab Quy trình, Kế hoạch, Pha chế vẫn hoạt động bình thường.</span>
    </div>`;
    return;
  }

  const nearBottom = el.scroll.scrollHeight - el.scroll.scrollTop - el.scroll.clientHeight < 120;
  if (!messages.length && !activeController) {
    const { resolved } = getActiveContexts();
    const suggestions = getQuickSuggestions(resolved);
    el.list.innerHTML = `<div class="ai-empty">
      <b>Hỏi AI</b>
      <span>Trợ lý hóa học tại bàn thí nghiệm — biết bạn đang làm bước nào và hỗ trợ chụp ảnh hiện tượng.</span>
      <div class="ai-suggestions">${suggestions.map((s) => `<button type="button" class="ai-suggestion" data-act="suggest" data-text="${esc(s)}">${esc(s)}</button>`).join("")}</div>
    </div>`;
    return;
  }

  el.list.innerHTML = messages.map((m, idx) => renderMessageHtml(m, idx)).join("") +
    (activeController && !messages.at(-1)?.text ? `<div class="ai-msg model"><div class="ai-typing" aria-label="Đang trả lời"><i></i><i></i><i></i></div></div>` : "");
  renderMath(el.list);
  if (nearBottom || activeController || messages.at(-1)?.role === "user") {
    el.scroll.scrollTop = el.scroll.scrollHeight;
  }
}

function renderPop(resetScroll = false) {
  if (!el.pop) return;
  el.pop.hidden = !popOpen;
  el.backdrop.hidden = !popOpen;
  if (!popOpen) return;

  const keepScroll = resetScroll ? 0 : el.pop.scrollTop;
  const mainModels = MODELS.filter((m) => m.group === "Chat đa phương thức");
  const legacyModels = MODELS.filter((m) => m.group === "Cũ");
  const p = paramsFor(settings.modelId, settings);

  const modelBtn = (m) => `
    <button type="button" class="ai-opt ${m.id === settings.modelId ? "on" : ""}" data-act="model" data-val="${esc(m.id)}" role="menuitemradio" aria-checked="${m.id === settings.modelId}">
      <span class="ai-opt-meta"><span>${esc(m.label)}</span><span class="ai-opt-note">${esc(m.note)}${m.needsBlaze ? " · Blaze" : ""}</span></span>
      <i>${m.id === settings.modelId ? "✓" : ""}</i>
    </button>`;

  const { catalog, ids } = getActiveContexts();
  const selSet = new Set(ids);

  let ctxPickerHtml = "";
  if (settings.includeContext) {
    if (!catalog.length) {
      ctxPickerHtml = `<div class="ai-pop-note">Chưa có ngữ cảnh nào. Mở một bài ở tab Quy trình hoặc nhập thông số ở tab Pha chế.</div>`;
    } else {
      const specialItems = catalog.filter((c) => c.kind !== "step");
      const stepItems = catalog.filter((c) => c.kind === "step");
      ctxPickerHtml = `<div class="ai-pop-h">Chọn ngữ cảnh gửi kèm <small>${selSet.size}/${catalog.length}</small></div>
        <div class="ai-ctx-list">
          ${specialItems.map((it) => `
            <label class="ai-ctx-item">
              <input type="checkbox" data-act="ctx-item" data-id="${esc(it.id)}" ${selSet.has(it.id) ? "checked" : ""}>
              <span>${esc(it.label)}</span>
            </label>`).join("")}
        </div>
        ${ctxGridHtml(stepItems, selSet)}
        <div class="ai-pop-foot">
          <button type="button" class="link-btn" data-act="ctx-auto">Tự động (bước đang xem)</button>
          <button type="button" class="link-btn muted" data-act="ctx-none">Bỏ chọn hết</button>
        </div>`;
    }
  } else {
    ctxPickerHtml = `<div class="ai-pop-note">Đang tắt: AI chỉ trả lời như trợ lý hóa học chung.</div>`;
  }

  el.pop.innerHTML = `
    <div class="ai-pop-h">Mô hình <small>${getProvider() === PROVIDERS.FIREBASE_AI_LOGIC ? "Firebase AI Logic" : "Gemini Direct"}</small></div>
    ${mainModels.map(modelBtn).join("")}
    ${settings.customModelId ? modelBtn({ id: settings.customModelId, label: settings.customModelId, note: "Model ID tùy chỉnh", needsBlaze: false }) : ""}
    <details class="ai-legacy">
      <summary>Model cũ &amp; bản xem trước (${legacyModels.length})</summary>
      ${legacyModels.map(modelBtn).join("")}
    </details>
    <div class="ai-custom-row">
      <input type="text" class="inp sm" data-role="custom-model" placeholder="Thêm Model ID (vd: gemini-…)" value="${esc(settings.customModelId)}" maxlength="120" autocomplete="off">
      <button type="button" class="btn sm" data-act="save-custom-model">Lưu</button>
    </div>
    <div class="ai-pop-sep"></div>
    <div class="ai-switch-row">
      <span>Chèn ngữ cảnh</span>
      <button type="button" class="ai-switch ${settings.includeContext ? "on" : ""}" role="switch" aria-checked="${settings.includeContext}" data-act="ctx-toggle" aria-label="Chèn ngữ cảnh"><i></i></button>
    </div>
    ${ctxPickerHtml}
    <div class="ai-pop-sep"></div>
    <button type="button" class="ai-adv-btn" data-act="adv" aria-expanded="${advOpen}"><span>Tinh chỉnh sâu</span><span class="chev" aria-hidden="true"></span></button>
    ${advOpen ? `
      <div class="ai-adv">
        <div class="ai-adv-title">Cài đặt cho <b>${esc(getModelLabel(settings.modelId))}</b></div>
        <div class="ai-field">
          <div class="ai-field-h"><span>Mức suy luận</span><em>${THINKING_LEVELS.find(([v]) => v === settings.thinkingLevel)?.[1] || "Tự động"}</em></div>
          <div class="ai-chips">${THINKING_LEVELS.map(([val, lbl]) => `<button type="button" class="ai-chip ${settings.thinkingLevel === val ? "on" : ""}" data-act="tune" data-key="thinkingLevel" data-val="${val}">${esc(lbl)}</button>`).join("")}</div>
        </div>
        <div class="ai-field">
          <div class="ai-field-h"><span>Độ dài trả lời tối đa</span><em>${p.maxOutputTokens.toLocaleString("vi-VN")} tokens</em></div>
          <div class="ai-chips">${OUTPUT_CHOICES.map((n) => `<button type="button" class="ai-chip ${settings.maxOutputTokens === n ? "on" : ""}" data-act="tune" data-key="maxOutputTokens" data-val="${n}">${n.toLocaleString("vi-VN")}</button>`).join("")}</div>
        </div>
        <div class="ai-field">
          <div class="ai-field-h"><span>Số lượt nhớ</span><em>${settings.memoryTurns} lượt</em></div>
          <div class="ai-chips">${MEMORY_CHOICES.map((n) => `<button type="button" class="ai-chip ${settings.memoryTurns === n ? "on" : ""}" data-act="tune" data-key="memoryTurns" data-val="${n}">${n} lượt</button>`).join("")}</div>
        </div>
        <div class="ai-pop-foot">
          <button type="button" class="link-btn" data-act="tune-reset">Về mặc định</button>
        </div>
      </div>` : ""}`;
  renderMath(el.pop);
  el.pop.scrollTop = keepScroll;
}

function ctxGridHtml(stepOpts, sel) {
  if (!stepOpts.length) return "";
  const cols = [];
  stepOpts.forEach((o) => {
    (cols[o.si] ||= { si: o.si, tag: o.secTag, items: [] }).items.push(o);
  });
  const live = cols.filter(Boolean);
  const rows = Math.max(...live.map((c) => c.items.length));
  const grid = live.map((c) => {
    const count = c.items.filter((o) => sel.has(o.id)).length;
    const all = count === c.items.length;
    return `<div class="ai-ctx-col">
      <button type="button" class="ai-ctx-colh ${all ? "all" : ""} ${count > 0 && !all ? "partial" : ""}" data-act="ctx-col-toggle" data-si="${c.si}" aria-pressed="${all}" title="Chọn/bỏ cả cột ${esc(c.tag)}"><b>${esc(c.tag)}</b></button>
      ${c.items.map((o) => `<button type="button" class="ai-ctx-cell ${sel.has(o.id) ? "on" : ""}" data-act="ctx-step" data-id="${esc(o.id)}" aria-pressed="${sel.has(o.id)}" title="${esc(o.num + " " + o.short)}">${esc(o.num)}</button>`).join("")}
      ${Array.from({ length: rows - c.items.length }, () => `<span class="ai-ctx-cell empty" aria-hidden="true"></span>`).join("")}
    </div>`;
  }).join("");
  return `<div class="ai-ctx-gridwrap"><div class="ai-ctx-grid" style="--cols:${live.length}">${grid}</div></div>`;
}

function setPop(open) {
  popOpen = open;
  if (open) attMenuOpen = false;
  if (el.attMenu) el.attMenu.hidden = !attMenuOpen;
  renderPop();
  updateBar();
}

function clearAttachments() {
  attachmentGen += 1;
  preparingFiles = false;
  attachments.forEach((a) => { if (a.previewUrl) URL.revokeObjectURL(a.previewUrl); });
  attachments = [];
  renderContextBar();
  updateBar();
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const gen = ++attachmentGen;
  preparingFiles = true;
  updateBar();
  setStatus("Đang xử lý tệp đính kèm…");
  try {
    for (const file of files) {
      const prepared = await prepareAttachment(file);
      if (gen !== attachmentGen) return;
      const total = attachments.reduce((sum, item) => sum + item.size, prepared.size);
      if (total > MAX_REQUEST_BYTES) throw new Error("ai/request-too-large");
      prepared.previewUrl = prepared.mimeType.startsWith("image/") ? URL.createObjectURL(file) : "";
      attachments.push(prepared);
    }
    renderContextBar();
    setStatus("");
  } catch (err) {
    if (gen !== attachmentGen) return;
    setStatus(getAttachmentErrorMessage(err), true);
  } finally {
    if (gen === attachmentGen) {
      preparingFiles = false;
      renderContextBar();
      updateBar();
    }
  }
}

function autoGrow() {
  if (!el.input) return;
  el.input.style.height = "auto";
  el.input.style.height = Math.min(el.input.scrollHeight, 140) + "px";
}

async function sendPrompt(overrideText = null, { isRegenerate = false } = {}) {
  if (activeController) {
    activeController.abort();
    setStatus("Đang dừng câu trả lời…");
    el.send.disabled = true;
    return;
  }
  if (preparingFiles) return;

  let prompt = overrideText != null ? String(overrideText).trim() : el.input.value.trim();
  if (!prompt && !attachments.length) return;
  if (!prompt) prompt = "Hãy phân tích hình ảnh / tệp đính kèm này trong bối cảnh thí nghiệm hóa học.";

  const { resolved, blocked } = getActiveContexts();
  if (blocked) {
    setStatus("Ngữ cảnh vượt giới hạn token. Hãy bỏ bớt mục trước khi gửi.", true);
    return;
  }

  const p = paramsFor(settings.modelId, settings);
  const priorHistory = messages.filter((m) => !m.error && !m.failed).slice(-p.memoryTurns * 2);
  const reqAttachments = isRegenerate ? [] : attachments.slice();
  const systemInstruction = composeSystemInstruction(resolved, settings.includeContext);

  if (estimateMessageRequestBytes({ history: priorHistory, prompt, attachments: reqAttachments, systemInstruction }) > MAX_REQUEST_BYTES) {
    setStatus("Yêu cầu vượt giới hạn 20 MB. Bỏ bớt tệp hoặc giảm số lượt nhớ.", true);
    return;
  }

  setStatus("");
  popOpen = false;
  attMenuOpen = false;
  if (el.attMenu) el.attMenu.hidden = true;
  renderPop();

  const userMsg = {
    role: "user",
    text: prompt,
    ...(reqAttachments.length ? { attachmentNames: reqAttachments.map((a) => a.name) } : {})
  };
  if (!isRegenerate) {
    messages.push(userMsg);
    saveHistory(currentScopeId, messages);
    el.input.value = "";
    autoGrow();
    if (reqAttachments.length) clearAttachments();
  }

  const assistantMsg = { role: "model", text: "", note: "", truncated: false };
  messages.push(assistantMsg);
  activeController = new AbortController();
  const signal = activeController.signal;
  updateBar();
  renderMessages();

  const schedulePaint = () => {
    if (framePending) return;
    framePending = true;
    frameId = requestAnimationFrame(() => {
      framePending = false;
      frameId = null;
      const lastNode = el.list?.querySelector(`article[data-idx="${messages.length - 1}"] .ai-text`);
      if (lastNode) {
        lastNode.innerHTML = richHtml(assistantMsg.text);
        renderMath(lastNode);
        el.scroll.scrollTop = el.scroll.scrollHeight;
      } else {
        renderMessages();
      }
    });
  };

  try {
    const result = await streamMessage({
      modelId: settings.modelId,
      history: priorHistory,
      prompt,
      attachments: reqAttachments,
      systemInstruction,
      params: p,
      signal,
      onDelta(delta) {
        assistantMsg.text += delta;
        schedulePaint();
      },
      onRetry(failedLabel, nextLabel) {
        assistantMsg.text = "";
        setStatus(`${failedLabel} đang bận, đang thử ${nextLabel}…`);
      },
      onFallback(usedLabel, originalLabel) {
        assistantMsg.note = `${originalLabel} quá tải, đã chuyển sang ${usedLabel}.`;
        setStatus(assistantMsg.note);
      }
    });

    if (result.finishReason === "MAX_TOKENS") assistantMsg.truncated = true;
    if (result.cancelled) {
      setStatus("Đã dừng tạo câu trả lời.");
    } else if (!assistantMsg.note) {
      setStatus(`Đã trả lời bằng ${getModelLabel(result.modelId)}.`);
    }
  } catch (err) {
    if (assistantMsg.text.trim()) {
      setStatus(getAiErrorMessage(err), true);
    } else {
      messages.pop();
      if (!isRegenerate) userMsg.failed = true;
      messages.push({ role: "model", error: true, text: getAiErrorMessage(err) });
      setStatus(getAiErrorMessage(err), true);
    }
  } finally {
    if (framePending && frameId != null) {
      cancelAnimationFrame(frameId);
      framePending = false;
      frameId = null;
    }
    activeController = null;
    saveHistory(currentScopeId, messages);
    updateBar();
    renderMessages();
  }
}

async function handleInsertToStep(field, text) {
  const label = field === "observation" ? "Hiện tượng" : "Giải thích & PTPƯ";
  const choice = await openModal({
    title: `Chèn vào ${label}`,
    html: `<p>Nội dung sẽ được đưa vào ô <b>${esc(label)}</b> của bước đang mở (chưa tự lưu lên Firebase — bạn có thể xem lại trước khi bấm Lưu).</p>`,
    buttons: [
      { label: "Hủy", value: null },
      { label: "Nối thêm", value: "append" },
      { label: "Thay thế", kind: "primary", value: "replace" }
    ]
  });
  if (!choice) return;
  const ok = sop.insertAiText?.(field, text, choice);
  if (ok) {
    toast(`Đã chèn vào ${label}. Chuyển sang tab Quy trình để xem và lưu.`, "success");
  } else {
    toast("Chưa mở bước thí nghiệm nào ở tab Quy trình.", "warn");
  }
}

function startNewChat() {
  if (activeController) activeController.abort();
  clearAttachments();
  messages = [];
  clearHistory(currentScopeId);
  setStatus("");
  renderMessages();
  updateBar();
  el.input?.focus();
}

export function attachContextAndOpen({ contextIds = null, highlight = null, draft = null } = {}) {
  if (highlight) pendingHighlight = highlight;
  if (draft) pendingDraft = draft;
  if (Array.isArray(contextIds)) {
    const base = manualContextIds ? manualContextIds.slice() : getEffectiveIds(getCatalog());
    manualContextIds = Array.from(new Set([...base, ...contextIds]));
  }
  if (root) {
    renderContextBar();
    updateBar();
    if (!messages.length) renderMessages();
  }
}

export function init(host) {
  root = host;
  settings = readSettings();
  currentScopeId = activeScopeId();
  messages = readHistory(currentScopeId);

  root.innerHTML = `<div class="ai-chat">
    <div class="ai-topbar">
      <span class="ai-topbar-title" id="ai-top-title">AI · Trợ lý hóa học</span>
      <div class="ai-topbar-actions">
        <button type="button" class="link-btn" data-act="new-chat" title="Bắt đầu cuộc trò chuyện mới (giữ nguyên ngữ cảnh)">Cuộc trò chuyện mới</button>
      </div>
    </div>
    <div class="ai-scroll" id="ai-scroll" role="log" aria-live="polite" aria-label="Cuộc trò chuyện với AI"><div class="ai-list" id="ai-list"></div></div>
    <div class="ai-dock">
      <p class="ai-status-line" id="ai-status" aria-live="polite"></p>
      <div class="ai-ctx-bar" id="ai-ctx-bar" hidden>
        <div class="ai-att-list" id="ai-att-list" hidden></div>
        <div class="ai-ctx-chips" id="ai-ctx-chips"></div>
        <p class="ai-ctx-stats" id="ai-ctx-stats"></p>
      </div>
      <div class="ai-backdrop" id="ai-backdrop" hidden></div>
      <div class="ai-pop" id="ai-pop" role="dialog" aria-label="Chọn mô hình và ngữ cảnh" hidden></div>
      <div class="ai-bar">
        <textarea id="ai-input" rows="1" placeholder="Hỏi AI về bước thí nghiệm, phương trình hoặc ảnh hiện tượng…" autocomplete="off" enterkeyhint="send"></textarea>
        <input type="file" id="ai-file-input" class="sr-only" multiple accept="image/*,application/pdf,audio/*,video/*" tabindex="-1">
        <input type="file" id="ai-cam-input" class="sr-only" accept="image/*" capture="environment" tabindex="-1">
        <div class="ai-bar-row">
          <button type="button" class="ai-att-btn" id="ai-att-btn" data-act="att-menu" aria-label="Đính kèm tệp hoặc chụp ảnh" title="Đính kèm ảnh, PDF, âm thanh, video">+</button>
          <div class="ai-att-menu" id="ai-att-menu" hidden>
            <button type="button" class="ai-att-action" data-act="pick-file">Chọn tệp (ảnh, PDF…)</button>
            <button type="button" class="ai-att-action" data-act="take-photo">Chụp ảnh hiện tượng</button>
          </div>
          <button type="button" class="ai-model" id="ai-model" data-act="pop" aria-haspopup="dialog" aria-expanded="false"></button>
          <button type="button" class="ai-send" id="ai-send" data-act="send" aria-label="Gửi" disabled>Gửi</button>
        </div>
      </div>
    </div>
  </div>`;

  el = {
    topTitle: root.querySelector("#ai-top-title"),
    scroll: root.querySelector("#ai-scroll"),
    list: root.querySelector("#ai-list"),
    status: root.querySelector("#ai-status"),
    ctxBar: root.querySelector("#ai-ctx-bar"),
    attList: root.querySelector("#ai-att-list"),
    ctxChips: root.querySelector("#ai-ctx-chips"),
    ctxStats: root.querySelector("#ai-ctx-stats"),
    pop: root.querySelector("#ai-pop"),
    backdrop: root.querySelector("#ai-backdrop"),
    input: root.querySelector("#ai-input"),
    fileInput: root.querySelector("#ai-file-input"),
    camInput: root.querySelector("#ai-cam-input"),
    attBtn: root.querySelector("#ai-att-btn"),
    attMenu: root.querySelector("#ai-att-menu"),
    model: root.querySelector("#ai-model"),
    send: root.querySelector("#ai-send")
  };

  const chatEl = root.querySelector(".ai-chat");
  const dockEl = root.querySelector(".ai-dock");
  const fitPop = () => {
    const room = chatEl.clientHeight - dockEl.offsetHeight - 54;
    if (room > 0) chatEl.style.setProperty("--ai-pop-max", Math.max(180, Math.floor(room)) + "px");
  };
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(fitPop);
    ro.observe(chatEl);
    ro.observe(dockEl);
  }
  window.addEventListener("resize", fitPop);

  el.input.addEventListener("input", () => { autoGrow(); updateBar(); });
  el.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer: coarse)").matches) {
      e.preventDefault();
      if (!activeController) sendPrompt();
    }
  });
  el.input.addEventListener("paste", (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgs = items.filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter(Boolean);
    if (imgs.length) { e.preventDefault(); handleFiles(imgs); }
  });
  el.fileInput.addEventListener("change", () => { handleFiles(el.fileInput.files); el.fileInput.value = ""; attMenuOpen = false; el.attMenu.hidden = true; });
  el.camInput.addEventListener("change", () => { handleFiles(el.camInput.files); el.camInput.value = ""; attMenuOpen = false; el.attMenu.hidden = true; });
  el.backdrop.addEventListener("click", () => setPop(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (popOpen) setPop(false);
      if (attMenuOpen) { attMenuOpen = false; el.attMenu.hidden = true; }
    }
  });

  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t || t.tagName === "INPUT") return;
    switch (t.dataset.act) {
      case "send": return sendPrompt();
      case "new-chat": return startNewChat();
      case "pop": return setPop(!popOpen);
      case "att-menu":
        attMenuOpen = !attMenuOpen;
        el.attMenu.hidden = !attMenuOpen;
        break;
      case "pick-file": el.fileInput.click(); break;
      case "take-photo": el.camInput.click(); break;
      case "rm-att": {
        const idx = Number(t.dataset.idx);
        const removed = attachments.splice(idx, 1)[0];
        if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
        renderContextBar(); updateBar();
        break;
      }
      case "rm-ctx": {
        const id = t.dataset.id;
        const catalog = getCatalog();
        manualContextIds = getEffectiveIds(catalog).filter((x) => x !== id);
        if (id === "highlight") pendingHighlight = null;
        if (id === "draft") pendingDraft = null;
        renderContextBar(); updateBar();
        if (!messages.length) renderMessages();
        break;
      }
      case "suggest":
        el.input.value = t.dataset.text || "";
        sendPrompt();
        break;
      case "copy-msg": {
        const m = messages[Number(t.dataset.idx)];
        if (m?.text) {
          navigator.clipboard?.writeText(m.text).then(() => toast("Đã sao chép câu trả lời", "success", 1600)).catch(() => {});
        }
        break;
      }
      case "regen-msg": {
        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        if (!lastUser) break;
        if (messages.at(-1)?.role === "model") messages.pop();
        sendPrompt(lastUser.text, { isRegenerate: true });
        break;
      }
      case "continue-msg":
        sendPrompt("Hãy viết tiếp phần nội dung vừa bị cắt ở trên.");
        break;
      case "insert-obs": {
        const m = messages[Number(t.dataset.idx)];
        if (m?.text) handleInsertToStep("observation", m.text);
        break;
      }
      case "insert-exp": {
        const m = messages[Number(t.dataset.idx)];
        if (m?.text) handleInsertToStep("explanation", m.text);
        break;
      }
      case "model":
        settings = saveSettings({ modelId: t.dataset.val });
        renderPop(); updateBar();
        break;
      case "save-custom-model": {
        const inp = el.pop.querySelector('[data-role="custom-model"]');
        const val = (inp?.value || "").trim();
        if (!val) {
          settings = saveSettings({ customModelId: "" });
          renderPop(); updateBar();
          break;
        }
        if (!isValidModelId(val)) {
          toast("Model ID không hợp lệ (chỉ chữ, số, ., _, /, -).", "warn");
          break;
        }
        settings = saveSettings({ customModelId: val, modelId: val });
        renderPop(); updateBar();
        break;
      }
      case "ctx-toggle":
        settings = saveSettings({ includeContext: !settings.includeContext });
        renderPop(true); renderContextBar(); updateBar();
        break;
      case "ctx-auto":
        manualContextIds = null;
        renderPop(); renderContextBar(); updateBar();
        break;
      case "ctx-none":
        manualContextIds = [];
        pendingHighlight = null;
        pendingDraft = null;
        renderPop(); renderContextBar(); updateBar();
        break;
      case "ctx-col-toggle": {
        const catalog = getCatalog();
        const colSteps = catalog.filter((o) => o.kind === "step" && String(o.si) === t.dataset.si);
        const sel = new Set(getEffectiveIds(catalog));
        const all = colSteps.length > 0 && colSteps.every((o) => sel.has(o.id));
        colSteps.forEach((o) => (all ? sel.delete(o.id) : sel.add(o.id)));
        manualContextIds = [...sel];
        renderPop(); renderContextBar(); updateBar();
        break;
      }
      case "ctx-step": {
        const catalog = getCatalog();
        const sel = new Set(getEffectiveIds(catalog));
        sel.has(t.dataset.id) ? sel.delete(t.dataset.id) : sel.add(t.dataset.id);
        manualContextIds = [...sel];
        renderPop(); renderContextBar(); updateBar();
        break;
      }
      case "adv":
        advOpen = !advOpen;
        renderPop();
        if (advOpen) el.pop.querySelector(".ai-adv")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        break;
      case "tune": {
        const key = t.dataset.key;
        const val = key === "thinkingLevel" ? t.dataset.val : Number(t.dataset.val);
        settings = saveSettings({ [key]: val });
        renderPop();
        break;
      }
      case "tune-reset":
        resetModelTuning();
        settings = saveSettings({ thinkingLevel: "", maxOutputTokens: 8192, memoryTurns: 5 });
        renderPop();
        break;
    }
  });

  root.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset?.act === "ctx-item") {
      const catalog = getCatalog();
      const sel = new Set(getEffectiveIds(catalog));
      t.checked ? sel.add(t.dataset.id) : sel.delete(t.dataset.id);
      manualContextIds = [...sel];
      renderPop(); renderContextBar(); updateBar();
    } else if (t.dataset?.act === "ctx-part") {
      const id = t.dataset.id;
      const part = t.dataset.part;
      const cur = Array.isArray(partSelections[id]) ? partSelections[id].slice() : ["guide", "data", "obs", "exp"];
      partSelections[id] = t.checked ? Array.from(new Set([...cur, part])) : cur.filter((x) => x !== part);
      renderContextBar(); updateBar();
    } else if (t.dataset?.act === "ctx-mode") {
      partSelections[t.dataset.id] = t.value;
      renderContextBar(); updateBar();
    }
  });

  ["run", "experiments", "logs"].forEach((ev) => on(ev, () => {
    syncScopeHistory();
    updateTopbar();
    renderContextBar();
    updateBar();
  }));

  updateTopbar();
  renderContextBar();
  updateBar();
  renderMessages();

  if (getProvider() === PROVIDERS.DIRECT) {
    loadDirectConfig().then(() => { updateBar(); renderMessages(); }).catch(() => {});
  }
}

export function onShow() {
  settings = readSettings();
  syncScopeHistory();
  updateTopbar();
  renderContextBar();
  updateBar();
  if (popOpen) renderPop();
  renderMessages();
  if (el.scroll) el.scroll.scrollTop = el.scroll.scrollHeight;
}
