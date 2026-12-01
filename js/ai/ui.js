import { canUseAI } from "../core/auth.js";
import { getGlobalAIConfig } from "../data/ai-access.js";
import { copyTextToClipboard } from "../render/clipboard.js";
import { renderRichText } from "../render/rich-text.js";
import { clear, h, svgIcon, toast } from "../ui/dom.js";
import { addAttachments, extractClipboardImages } from "./attachments.js";
import { clearConversation, getConversation, sendAIMessage } from "./client.js";
import { MAX_ATTACHMENTS } from "./config.js";
import {
  getContextSummaryLabel,
  getLessonContext,
  getQuickPrompts,
  subscribeContext
} from "./context.js";
import { AI_MODELS, DEFAULT_MODEL_ID } from "./models.js";

let initialized = false;
let panelOpen = false;
let includeContext = true;
let selectedModelId = DEFAULT_MODEL_ID;
let pendingSelection = "";
let pendingAttachments = [];
let activeAbortController = null;
let streamingMessageNode = null;
let globalConfigLoaded = false;

let topbarButton = null;
let panelBackdrop = null;
let panelRoot = null;
let modelSelect = null;
let contextBadgeButton = null;
let selectionBanner = null;
let quickPromptsBar = null;
let messageList = null;
let attachmentBar = null;
let composerInput = null;
let fileInput = null;
let sendButton = null;
let selectionPopover = null;
let selectionCheckTimer = null;

function activeUnitId() {
  return getLessonContext().unitId || null;
}

function updateTopbarButton(authState) {
  if (!topbarButton) return;
  if (!authState || authState.status !== "signed_in") {
    topbarButton.hidden = true;
    closeAIPanel();
    return;
  }
  topbarButton.hidden = false;
  clear(topbarButton);
  const allowed = canUseAI();
  topbarButton.classList.toggle("is-locked", !allowed);
  topbarButton.classList.toggle("is-active", allowed && panelOpen);
  topbarButton.setAttribute("aria-expanded", String(allowed && panelOpen));
  topbarButton.setAttribute("aria-label", allowed ? "Mở Trợ lý AI" : "Trợ lý AI (chưa cấp quyền)");
  topbarButton.title = allowed
    ? "Trợ lý AI theo ngữ cảnh bài học"
    : "Tài khoản chưa được quản trị viên cấp quyền sử dụng AI";

  topbarButton.append(
    svgIcon(allowed ? "sparkles" : "lock", { size: 17 }),
    h("span", { class: "ai-topbar-label", text: "Trợ lý AI" })
  );
}

function renderContextBadge() {
  if (!contextBadgeButton) return;
  const ctx = getLessonContext();
  const label = getContextSummaryLabel(ctx);
  clear(contextBadgeButton);
  contextBadgeButton.classList.toggle("is-on", includeContext);
  contextBadgeButton.setAttribute("aria-pressed", String(includeContext));
  contextBadgeButton.append(
    h("span", { class: "ai-context-dot", "aria-hidden": "true" }),
    h("span", {
      class: "ai-context-text",
      text: includeContext ? `Đang gắn: ${label}` : "Đã tắt ngữ cảnh bài học (nhấn để bật)"
    })
  );
}

function renderSelectionBanner() {
  if (!selectionBanner) return;
  clear(selectionBanner);
  if (!pendingSelection) {
    selectionBanner.hidden = true;
    return;
  }
  selectionBanner.hidden = false;
  const snippet = pendingSelection.length > 160
    ? `${pendingSelection.slice(0, 160)}…`
    : pendingSelection;
  selectionBanner.append(
    h("div", { class: "ai-selection-chip-body" },
      h("span", { class: "ai-selection-chip-label", text: "Đoạn bôi đen" }),
      h("p", { class: "ai-selection-chip-text", text: snippet })),
    h("button", {
      class: "ai-chip-remove",
      type: "button",
      "aria-label": "Bỏ đoạn bôi đen",
      onClick: () => {
        pendingSelection = "";
        renderSelectionBanner();
      }
    }, svgIcon("close", { size: 14 }))
  );
}

function renderQuickPrompts() {
  if (!quickPromptsBar) return;
  clear(quickPromptsBar);
  const prompts = getQuickPrompts(getLessonContext());
  for (const item of prompts) {
    quickPromptsBar.append(h("button", {
      class: "ai-quick-chip",
      type: "button",
      text: item.label,
      onClick: () => {
        if (activeAbortController) return;
        composerInput.value = item.prompt;
        void handleSubmit();
      }
    }));
  }
}

function renderAttachments() {
  if (!attachmentBar) return;
  clear(attachmentBar);
  attachmentBar.hidden = pendingAttachments.length === 0;
  for (const item of pendingAttachments) {
    attachmentBar.append(
      h("div", { class: "ai-attachment-thumb" },
        h("img", { src: item.previewUrl, alt: item.name }),
        h("button", {
          class: "ai-attachment-remove",
          type: "button",
          "aria-label": `Gỡ ảnh ${item.name}`,
          onClick: () => {
            pendingAttachments = pendingAttachments.filter(att => att.id !== item.id);
            renderAttachments();
          }
        }, svgIcon("close", { size: 12 })))
    );
  }
}

function renderMessageBubble(msg) {
  const isUser = msg.role === "user";
  const body = isUser
    ? h("div", { class: "ai-msg-user-body" },
      msg.text ? h("p", { class: "ai-msg-user-text", text: msg.text }) : null,
      Array.isArray(msg.attachments) && msg.attachments.length
        ? h("div", { class: "ai-msg-images" }, ...msg.attachments.map(att =>
          h("img", { src: att.previewUrl, alt: att.name || "Ảnh đính kèm" })))
        : null)
    : renderRichText(msg.text || "", { className: "ai-msg-rich" });

  const footer = !isUser
    ? h("div", { class: "ai-msg-footer" },
      h("button", {
        class: "ai-msg-copy",
        type: "button",
        onClick: () => { void copyTextToClipboard(msg.text || "", "Đã sao chép câu trả lời."); }
      }, svgIcon("copy", { size: 14 }), h("span", { text: "Sao chép" })))
    : null;

  return h("article", {
    class: `ai-message ${isUser ? "ai-message-user" : "ai-message-model"}`
  },
  h("div", { class: "ai-message-bubble" }, body),
  footer);
}

function scrollMessagesToBottom() {
  if (!messageList) return;
  messageList.scrollTop = messageList.scrollHeight;
}

function renderMessages() {
  if (!messageList) return;
  clear(messageList);
  const history = getConversation(activeUnitId());
  if (!history.length) {
    const ctx = getLessonContext();
    messageList.append(
      h("div", { class: "ai-empty-state" },
        h("div", { class: "ai-empty-icon" }, svgIcon("sparkles", { size: 22 })),
        h("h3", { text: "Trợ lý học tập LabBook" }),
        h("p", {
          text: ctx.unit
            ? `Đang bám sát ${getContextSummaryLabel(ctx)}. Bạn có thể hỏi về khái niệm, công thức, dán ảnh đề bài (Ctrl+V) hoặc bôi đen bất kỳ đoạn nào trong bài.`
            : "Chọn một bài giảng hoặc đặt câu hỏi ngay tại đây. Hỗ trợ công thức LaTeX và đính kèm ảnh đề bài."
        }))
    );
    return;
  }
  for (const msg of history) {
    messageList.append(renderMessageBubble(msg));
  }
  scrollMessagesToBottom();
}

function updateComposerState() {
  if (!sendButton || !composerInput) return;
  const generating = Boolean(activeAbortController);
  clear(sendButton);
  sendButton.classList.toggle("is-stop", generating);
  sendButton.setAttribute("aria-label", generating ? "Dừng sinh câu trả lời" : "Gửi câu hỏi");
  sendButton.append(
    svgIcon(generating ? "stop" : "send", { size: 16 }),
    h("span", { text: generating ? "Dừng" : "Gửi" })
  );
  composerInput.disabled = generating;
}

async function handleSubmit() {
  if (!canUseAI()) {
    toast("Tài khoản chưa được quản trị viên cấp quyền sử dụng AI.");
    return;
  }
  if (activeAbortController) {
    activeAbortController.abort();
    return;
  }

  const prompt = composerInput.value.trim();
  const attachments = [...pendingAttachments];
  if (!prompt && !attachments.length) return;

  const selectionText = pendingSelection;
  composerInput.value = "";
  pendingAttachments = [];
  pendingSelection = "";
  renderAttachments();
  renderSelectionBanner();

  const unitId = activeUnitId();
  const abortController = new AbortController();
  activeAbortController = abortController;
  updateComposerState();

  // Hiển thị tin nhắn người dùng ngay lập tức + bong bóng đang trả lời.
  const emptyNode = messageList.querySelector(".ai-empty-state");
  if (emptyNode) emptyNode.remove();

  messageList.append(renderMessageBubble({
    role: "user",
    text: prompt,
    attachments
  }));

  const streamingContent = h("div", { class: "ai-streaming-body" },
    h("span", { class: "ai-typing-indicator", text: "Đang suy nghĩ..." }));
  streamingMessageNode = h("article", { class: "ai-message ai-message-model is-streaming" },
    h("div", { class: "ai-message-bubble" }, streamingContent));
  messageList.append(streamingMessageNode);
  scrollMessagesToBottom();

  try {
    await sendAIMessage({
      unitId,
      prompt,
      attachments,
      modelId: selectedModelId,
      includeContext,
      context: getLessonContext(),
      selectionText,
      signal: abortController.signal,
      onChunk: partialText => {
        if (!streamingMessageNode) return;
        clear(streamingContent);
        streamingContent.append(renderRichText(partialText, { className: "ai-msg-rich" }));
        scrollMessagesToBottom();
      }
    });
  } catch (error) {
    toast(error.message || "Không thể nhận phản hồi từ Trợ lý AI.");
    if (streamingMessageNode) {
      streamingMessageNode.remove();
      streamingMessageNode = null;
    }
    // Thêm khung lỗi ngay trong luồng chat để người học thấy rõ.
    messageList.append(h("div", { class: "ai-error-bubble", role: "alert", text: error.message || "Lỗi kết nối AI." }));
    composerInput.value = prompt;
    scrollMessagesToBottom();
    return;
  } finally {
    activeAbortController = null;
    streamingMessageNode = null;
    updateComposerState();
  }

  renderMessages();
  composerInput.focus();
}

async function handleImageFiles(files) {
  const { added, errors } = await addAttachments(pendingAttachments, files);
  if (added.length) {
    pendingAttachments = [...pendingAttachments, ...added];
    renderAttachments();
  }
  if (errors.length) toast(errors[0]);
}

function ensureGlobalConfigSynced() {
  if (globalConfigLoaded || !canUseAI()) return;
  globalConfigLoaded = true;
  void getGlobalAIConfig().then(config => {
    if (config?.defaultModel && modelSelect) {
      selectedModelId = config.defaultModel;
      modelSelect.value = selectedModelId;
    }
  }).catch(() => {
    globalConfigLoaded = false;
  });
}

function openAIPanel() {
  if (!canUseAI()) {
    toast("Tài khoản chưa được quản trị viên cấp quyền sử dụng AI.");
    return;
  }
  if (!panelRoot) buildPanelDom();
  ensureGlobalConfigSynced();
  panelOpen = true;
  panelRoot.hidden = false;
  panelBackdrop.hidden = false;
  document.body.classList.add("ai-panel-open");
  topbarButton?.classList.add("is-active");
  topbarButton?.setAttribute("aria-expanded", "true");
  renderContextBadge();
  renderSelectionBanner();
  renderQuickPrompts();
  renderMessages();
  renderAttachments();
  hideSelectionPopover();
  requestAnimationFrame(() => composerInput?.focus());
}

export function closeAIPanel() {
  if (!panelOpen) return;
  panelOpen = false;
  if (panelRoot) panelRoot.hidden = true;
  if (panelBackdrop) panelBackdrop.hidden = true;
  document.body.classList.remove("ai-panel-open");
  topbarButton?.classList.remove("is-active");
  topbarButton?.setAttribute("aria-expanded", "false");
}

export function openAIWithPrompt({ prompt = "", selectionText = "", autoSend = false } = {}) {
  if (!canUseAI()) {
    toast("Tài khoản chưa được quản trị viên cấp quyền sử dụng AI.");
    return;
  }
  if (selectionText) pendingSelection = selectionText.trim();
  openAIPanel();
  if (prompt && composerInput) {
    composerInput.value = prompt;
  }
  if (autoSend && prompt && !activeAbortController) {
    void handleSubmit();
  } else {
    composerInput?.focus();
  }
}

function buildPanelDom() {
  panelBackdrop = h("div", {
    id: "ai-backdrop",
    class: "ai-backdrop",
    hidden: true,
    onClick: closeAIPanel
  });

  modelSelect = h("select", {
    class: "ai-model-select",
    "aria-label": "Chọn model AI",
    onChange: event => {
      selectedModelId = event.target.value;
    }
  }, ...AI_MODELS.map(model => h("option", {
    value: model.id,
    text: `${model.label} · ${model.tier}`
  })));
  modelSelect.value = selectedModelId;

  const newChatButton = h("button", {
    class: "ai-icon-btn",
    type: "button",
    title: "Cuộc trò chuyện mới",
    "aria-label": "Cuộc trò chuyện mới",
    onClick: () => {
      if (activeAbortController) activeAbortController.abort();
      clearConversation(activeUnitId());
      renderMessages();
      toast("Đã bắt đầu cuộc trò chuyện mới.");
    }
  }, svgIcon("refresh", { size: 17 }));

  const closeButton = h("button", {
    class: "ai-icon-btn",
    type: "button",
    title: "Đóng Trợ lý AI",
    "aria-label": "Đóng Trợ lý AI",
    onClick: closeAIPanel
  }, svgIcon("close", { size: 18 }));

  contextBadgeButton = h("button", {
    class: "ai-context-badge is-on",
    type: "button",
    "aria-pressed": "true",
    title: "Nhấn để bật hoặc tắt gắn ngữ cảnh bài học hiện tại",
    onClick: () => {
      includeContext = !includeContext;
      renderContextBadge();
    }
  });

  selectionBanner = h("div", { class: "ai-selection-chip", hidden: true });
  quickPromptsBar = h("div", { class: "ai-quick-prompts", "aria-label": "Gợi ý hỏi nhanh" });
  messageList = h("div", { class: "ai-messages", role: "log", "aria-live": "polite" });
  attachmentBar = h("div", { class: "ai-attachments-bar", hidden: true });

  fileInput = h("input", {
    class: "visually-hidden",
    type: "file",
    accept: "image/*",
    multiple: true,
    tabindex: "-1",
    "aria-label": "Chọn ảnh đính kèm",
    onChange: event => {
      void handleImageFiles(event.target.files);
      event.target.value = "";
    }
  });

  const attachButton = h("button", {
    class: "ai-icon-btn",
    type: "button",
    title: `Đính kèm ảnh (tối đa ${MAX_ATTACHMENTS} ảnh) hoặc dán Ctrl+V`,
    "aria-label": "Đính kèm ảnh",
    onClick: () => fileInput.click()
  }, svgIcon("paperclip", { size: 18 }));

  composerInput = h("textarea", {
    class: "ai-composer-input",
    rows: "2",
    placeholder: "Hỏi về bài học, công thức hoặc dán ảnh đề bài (Ctrl+V)...",
    "aria-label": "Nhập câu hỏi cho Trợ lý AI"
  });
  composerInput.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  });
  composerInput.addEventListener("paste", event => {
    const images = extractClipboardImages(event);
    if (images.length) {
      event.preventDefault();
      void handleImageFiles(images);
    }
  });

  sendButton = h("button", {
    class: "ai-send-button",
    type: "button",
    onClick: () => { void handleSubmit(); }
  });
  updateComposerState();

  panelRoot = h("aside", {
    id: "ai-panel",
    class: "ai-panel",
    role: "dialog",
    "aria-label": "Trợ lý AI LabBook",
    hidden: true
  },
  h("header", { class: "ai-panel-header" },
    h("div", { class: "ai-panel-title-row" },
      h("div", { class: "ai-panel-title" },
        svgIcon("sparkles", { size: 18 }),
        h("h2", { text: "Trợ lý AI" })),
      h("div", { class: "ai-panel-header-actions" }, newChatButton, closeButton)),
    h("div", { class: "ai-panel-meta-row" },
      AI_MODELS.length > 1 ? modelSelect : null,
      contextBadgeButton)),
  quickPromptsBar,
  messageList,
  h("div", { class: "ai-composer-wrap" },
    selectionBanner,
    attachmentBar,
    h("div", { class: "ai-composer-box" },
      fileInput,
      attachButton,
      composerInput,
      sendButton)));

  document.body.append(panelBackdrop, panelRoot);
}

// --- Nút nổi ngữ cảnh khi bôi đen văn bản trong bài giảng ---
function hideSelectionPopover() {
  if (selectionPopover) selectionPopover.hidden = true;
}

function ensureSelectionPopover() {
  if (selectionPopover) return selectionPopover;
  selectionPopover = h("button", {
    id: "ai-selection-popover",
    class: "ai-selection-popover",
    type: "button",
    hidden: true,
    onMouseDown: event => {
      event.preventDefault();
    },
    onClick: () => {
      const selected = window.getSelection?.()?.toString().trim() || "";
      hideSelectionPopover();
      if (!selected) return;
      openAIWithPrompt({
        selectionText: selected,
        prompt: "Hãy giải thích rõ đoạn kiến thức mình vừa chọn và cho ví dụ minh họa ngắn gọn."
      });
    }
  },
  svgIcon("sparkles", { size: 15 }),
  h("span", { text: "Hỏi AI đoạn này" }));
  document.body.append(selectionPopover);
  return selectionPopover;
}

function refreshSelectionPopover() {
  if (!canUseAI() || getLessonContext().screen !== "unit") {
    hideSelectionPopover();
    return;
  }
  const selection = window.getSelection?.();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    hideSelectionPopover();
    return;
  }
  const text = selection.toString().trim();
  if (text.length < 3) {
    hideSelectionPopover();
    return;
  }
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer instanceof Element
    ? range.commonAncestorContainer
    : range.commonAncestorContainer?.parentElement;
  if (!container || !container.closest(".page-unit") || container.closest("input, textarea, button, #ai-panel")) {
    hideSelectionPopover();
    return;
  }
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideSelectionPopover();
    return;
  }
  const pop = ensureSelectionPopover();
  pop.hidden = false;
  const popWidth = pop.offsetWidth || 156;
  const popHeight = pop.offsetHeight || 38;
  const left = Math.min(
    Math.max(12, rect.left + rect.width / 2 - popWidth / 2),
    window.innerWidth - popWidth - 12
  );
  const topCandidate = rect.top - popHeight - 10;
  const top = topCandidate > 68 ? topCandidate : Math.min(window.innerHeight - popHeight - 12, rect.bottom + 10);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function scheduleSelectionCheck() {
  if (selectionCheckTimer) window.clearTimeout(selectionCheckTimer);
  selectionCheckTimer = window.setTimeout(() => {
    selectionCheckTimer = null;
    refreshSelectionPopover();
  }, 60);
}

export function initAIAssistant(authState) {
  topbarButton = document.getElementById("ai-button");
  if (!initialized) {
    initialized = true;
    topbarButton?.addEventListener("click", () => {
      if (!canUseAI()) {
        toast("Tài khoản chưa được quản trị viên cấp quyền sử dụng AI.");
        return;
      }
      if (panelOpen) closeAIPanel();
      else openAIPanel();
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && panelOpen) {
        event.preventDefault();
        closeAIPanel();
      }
    });

    document.addEventListener("selectionchange", scheduleSelectionCheck);
    window.addEventListener("scroll", hideSelectionPopover, { passive: true });
    window.addEventListener("resize", hideSelectionPopover, { passive: true });

    subscribeContext(() => {
      hideSelectionPopover();
      if (panelOpen) {
        renderContextBadge();
        renderQuickPrompts();
        renderMessages();
      }
    });
  }
  updateAIAssistantAuth(authState);
}

export function updateAIAssistantAuth(authState) {
  if (!canUseAI()) {
    closeAIPanel();
    hideSelectionPopover();
    globalConfigLoaded = false;
  }
  updateTopbarButton(authState);
}
