import { canUseAI } from "../core/auth.js";
import { get, set } from "../core/storage.js";
import { getGlobalAIConfig } from "../data/ai-access.js";
import { copyTextToClipboard } from "../render/clipboard.js";
import { renderRichText } from "../render/rich-text.js";
import { clear, h, svgIcon, toast } from "../ui/dom.js";
import { addAttachments, extractClipboardImages } from "./attachments.js";
import { clearConversation, getConversation, sendAIMessage } from "./client.js";
import { MAX_ATTACHMENTS } from "./config.js";
import {
  buildContextPromptBlock,
  getContextSummaryLabel,
  getLessonContext,
  getQuickPrompts,
  subscribeContext
} from "./context.js";
import { AI_MODELS, DEFAULT_MODEL_ID } from "./models.js";

const SETTINGS_KEY = "ai_ui_settings";
const OUTPUT_CHOICES = [2048, 4096, 8192, 16384];
const MEMORY_CHOICES = [3, 5, 10];
const DEFAULT_SETTINGS = {
  modelId: DEFAULT_MODEL_ID,
  customModelId: "",
  maxOutputTokens: 4096,
  memoryTurns: 5,
  includeContext: true,
  fullscreenPc: false
};

function readAISettings() {
  const saved = get(SETTINGS_KEY, null);
  if (!saved || typeof saved !== "object") return { ...DEFAULT_SETTINGS };
  return {
    modelId: typeof saved.modelId === "string" && /^[A-Za-z0-9._/-]{1,120}$/.test(saved.modelId)
      ? saved.modelId
      : DEFAULT_SETTINGS.modelId,
    customModelId: typeof saved.customModelId === "string" && /^[A-Za-z0-9._/-]{1,120}$/.test(saved.customModelId)
      ? saved.customModelId
      : "",
    maxOutputTokens: OUTPUT_CHOICES.includes(Number(saved.maxOutputTokens))
      ? Number(saved.maxOutputTokens)
      : DEFAULT_SETTINGS.maxOutputTokens,
    memoryTurns: MEMORY_CHOICES.includes(Number(saved.memoryTurns))
      ? Number(saved.memoryTurns)
      : DEFAULT_SETTINGS.memoryTurns,
    includeContext: typeof saved.includeContext === "boolean"
      ? saved.includeContext
      : DEFAULT_SETTINGS.includeContext,
    fullscreenPc: Boolean(saved.fullscreenPc)
  };
}

function saveAISettings(next) {
  set(SETTINGS_KEY, next);
}

function resolveModelLabel(modelId) {
  const found = AI_MODELS.find(item => item.id === modelId);
  return found ? found.label : modelId;
}

function estimateContextTokens(ctx, selectionText) {
  const text = buildContextPromptBlock(ctx, { selectionText });
  return Math.max(1, Math.round(text.length / 4));
}

let initialized = false;
let panelOpen = false;
let popoverOpen = false;
let attachMenuOpen = false;
let settings = readAISettings();
let pendingSelection = "";
let pendingAttachments = [];
let activeAbortController = null;
let streamingMessageNode = null;
let globalConfigLoaded = false;

let topbarButton = null;
let panelBackdrop = null;
let panelRoot = null;
let expandButton = null;
let statusNode = null;
let messageList = null;
let contextArea = null;
let attachmentList = null;
let contextChips = null;
let contextStats = null;
let attachMenu = null;
let attachButton = null;
let modelTrigger = null;
let modelDot = null;
let modelLabelNode = null;
let popoverNode = null;
let composerInput = null;
let fileInput = null;
let cameraInput = null;
let sendButton = null;
let selectionPopover = null;
let selectionCheckTimer = null;

function activeUnitId() {
  return getLessonContext().unitId || null;
}

function autoGrowInput() {
  if (!composerInput) return;
  composerInput.style.height = "auto";
  composerInput.style.height = `${Math.min(composerInput.scrollHeight, 140)}px`;
}

function setStatus(text = "", isError = false) {
  if (!statusNode) return;
  statusNode.textContent = text;
  statusNode.classList.toggle("ai-error", Boolean(isError));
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
    svgIcon(allowed ? "sparkles" : "lock", { size: 16 }),
    h("span", { class: "ai-topbar-label", text: "AI" })
  );
}

function applyFullscreenMode() {
  if (!panelRoot || !expandButton) return;
  const full = Boolean(settings.fullscreenPc);
  panelRoot.classList.toggle("is-fullscreen", full);
  document.body.classList.toggle("ai-panel-fullscreen", panelOpen && full);
  clear(expandButton);
  expandButton.append(svgIcon(full ? "collapse" : "expand", { size: 17 }));
  expandButton.setAttribute("aria-pressed", String(full));
  expandButton.setAttribute("aria-label", full ? "Thu về khung cạnh phải" : "Mở rộng toàn màn hình");
  expandButton.title = full ? "Thu về khung cạnh phải" : "Mở rộng toàn màn hình";
}

function updateModelTrigger() {
  if (!modelTrigger || !modelLabelNode || !modelDot) return;
  const ctx = getLessonContext();
  const hasCtx = settings.includeContext && (Boolean(ctx.unit) || Boolean(pendingSelection));
  modelLabelNode.textContent = resolveModelLabel(settings.modelId);
  modelDot.hidden = !hasCtx;
  modelTrigger.setAttribute("aria-expanded", String(popoverOpen));
  modelTrigger.setAttribute("aria-label", `Model: ${resolveModelLabel(settings.modelId)}`);
}

function renderContextArea() {
  if (!contextArea || !attachmentList || !contextChips || !contextStats) return;
  clear(attachmentList);
  clear(contextChips);

  // Tệp ảnh đính kèm
  attachmentList.hidden = pendingAttachments.length === 0;
  for (const item of pendingAttachments) {
    attachmentList.append(
      h("div", { class: "ai-attachment-item" },
        h("img", { class: "ai-attachment-preview", src: item.previewUrl, alt: "" }),
        h("span", { class: "ai-attachment-name", title: item.name, text: item.name }),
        h("span", { class: "ai-attachment-size", text: `${Math.max(1, Math.ceil((item.sizeBytes || 0) / 1024))} KB` }),
        h("button", {
          class: "ai-attachment-remove",
          type: "button",
          text: "×",
          "aria-label": `Gỡ ảnh ${item.name}`,
          onClick: () => {
            pendingAttachments = pendingAttachments.filter(att => att.id !== item.id);
            renderContextArea();
            updateComposerState();
          }
        }))
    );
  }

  // Các chip ngữ cảnh kiểu pill
  const ctx = getLessonContext();
  let chipCount = 0;

  if (ctx.unit && settings.includeContext) {
    chipCount += 1;
    contextChips.append(
      h("div", { class: "ai-context-chip" },
        h("span", { class: "ai-context-chip-label", title: getContextSummaryLabel(ctx), text: getContextSummaryLabel(ctx) }),
        h("button", {
          class: "ai-context-remove",
          type: "button",
          text: "×",
          "aria-label": "Tạm tắt gắn ngữ cảnh bài học",
          onClick: () => {
            updateSettings({ includeContext: false });
          }
        }))
    );
  }

  if (pendingSelection) {
    chipCount += 1;
    const snippet = pendingSelection.length > 64 ? `${pendingSelection.slice(0, 64)}…` : pendingSelection;
    contextChips.append(
      h("div", { class: "ai-context-chip is-selection" },
        h("span", { class: "ai-context-chip-label", title: pendingSelection, text: `Đoạn chọn: ${snippet}` }),
        h("button", {
          class: "ai-context-remove",
          type: "button",
          text: "×",
          "aria-label": "Bỏ đoạn văn bản đã chọn",
          onClick: () => {
            pendingSelection = "";
            renderContextArea();
            updateModelTrigger();
          }
        }))
    );
  }

  if (chipCount > 0) {
    const tokens = estimateContextTokens(ctx, pendingSelection);
    contextStats.textContent = `${chipCount} ngữ cảnh · khoảng ${tokens.toLocaleString("vi-VN")} token`;
  } else {
    contextStats.textContent = "";
  }

  contextArea.hidden = pendingAttachments.length === 0 && chipCount === 0;
  updateModelTrigger();
}

function updateSettings(patch) {
  settings = { ...settings, ...patch };
  saveAISettings(settings);
  applyFullscreenMode();
  renderContextArea();
  if (popoverOpen) renderPopover();
}

function closePopover() {
  popoverOpen = false;
  if (popoverNode) popoverNode.hidden = true;
  updateModelTrigger();
}

function closeAttachMenu() {
  attachMenuOpen = false;
  if (attachMenu) attachMenu.hidden = true;
  attachButton?.setAttribute("aria-expanded", "false");
}

function renderPopover() {
  if (!popoverNode) return;
  clear(popoverNode);

  const modelList = h("div", { class: "ai-model-list" });
  const addChoice = model => {
    const active = settings.modelId === model.id;
    modelList.append(
      h("button", {
        class: "ai-model-choice",
        type: "button",
        "aria-pressed": String(active),
        onClick: () => {
          updateSettings({ modelId: model.id });
          closePopover();
        }
      },
      h("span", { class: "ai-model-title", text: model.label }),
      h("span", { class: "ai-model-note", text: `${model.tier ? `${model.tier} · ` : ""}${model.description}` }))
    );
  };

  for (const model of AI_MODELS) addChoice(model);
  if (settings.customModelId && !AI_MODELS.some(m => m.id === settings.customModelId)) {
    addChoice({
      id: settings.customModelId,
      label: settings.customModelId,
      tier: "Tùy chỉnh",
      description: "Model ID nhập thủ công."
    });
  }

  const contextCheckbox = h("input", {
    type: "checkbox",
    checked: settings.includeContext,
    onChange: event => {
      updateSettings({ includeContext: event.target.checked });
    }
  });

  const outputSelect = h("select", {
    class: "ai-setting-select",
    onChange: event => {
      updateSettings({ maxOutputTokens: Number(event.target.value) });
    }
  }, ...OUTPUT_CHOICES.map(val => h("option", {
    value: String(val),
    selected: settings.maxOutputTokens === val,
    text: `${val.toLocaleString("vi-VN")} tokens`
  })));

  const memorySelect = h("select", {
    class: "ai-setting-select",
    onChange: event => {
      updateSettings({ memoryTurns: Number(event.target.value) });
    }
  }, ...MEMORY_CHOICES.map(val => h("option", {
    value: String(val),
    selected: settings.memoryTurns === val,
    text: `${val} lượt`
  })));

  const customInput = h("input", {
    class: "ai-custom-model-input",
    type: "text",
    placeholder: "Ví dụ: gemini-2.5-flash",
    autocomplete: "off",
    maxlength: "120",
    value: settings.customModelId
  });
  const customForm = h("form", {
    class: "ai-custom-model",
    onSubmit: event => {
      event.preventDefault();
      const val = customInput.value.trim();
      if (!/^[A-Za-z0-9._/-]{1,120}$/.test(val)) {
        toast("Nhập Model ID hợp lệ (không có dấu cách).");
        return;
      }
      updateSettings({ customModelId: val, modelId: val });
      closePopover();
    }
  },
  h("label", {}, h("span", { text: "Thêm Model ID" }), customInput),
  h("button", { class: "secondary-button", type: "submit", text: "Lưu" }));

  popoverNode.append(
    h("h3", { class: "ai-popover-heading", text: "Model & Ngữ cảnh" }),
    h("p", { class: "ai-model-group-heading", text: "Chọn mô hình Gemini" }),
    modelList,
    h("label", { class: "ai-context-setting" },
      contextCheckbox,
      h("span", { text: "Chèn ngữ cảnh bài đang học" })),
    h("p", {
      class: "ai-model-note ai-context-note",
      text: settings.includeContext
        ? "Nội dung mục bài học hiện tại sẽ tự động đi kèm câu hỏi."
        : "AI trả lời như trợ lý học tập chung, không đính kèm nội dung bài."
    }),
    h("details", { class: "ai-tuning" },
      h("summary", { text: "Tùy chỉnh sâu" }),
      h("div", { class: "ai-tuning-grid" },
        h("label", {}, h("span", { text: "Độ dài tối đa" }), outputSelect),
        h("label", {}, h("span", { text: "Ghi nhớ lượt trước" }), memorySelect))),
    customForm
  );
}

function renderMessageNode(msg) {
  const isUser = msg.role === "user";
  if (isUser) {
    const filesNode = Array.isArray(msg.attachments) && msg.attachments.length
      ? h("div", { class: "ai-message-files" }, ...msg.attachments.map(att =>
        h("div", { class: "ai-message-file-row" },
          att.previewUrl ? h("img", { class: "ai-msg-thumb", src: att.previewUrl, alt: att.name || "Ảnh" }) : null,
          h("span", { class: "ai-message-file", text: att.name || "Ảnh đính kèm" }))))
      : null;

    return h("article", { class: "ai-message user" },
      msg.text ? h("div", { class: "ai-user-text", text: msg.text }) : null,
      filesNode);
  }

  return h("article", { class: "ai-message assistant" },
    h("div", { class: "ai-message-content" }, renderRichText(msg.text || "", { className: "ai-msg-rich" })),
    h("div", { class: "ai-msg-footer" },
      h("button", {
        class: "ai-msg-copy",
        type: "button",
        onClick: () => { void copyTextToClipboard(msg.text || "", "Đã sao chép câu trả lời."); }
      }, svgIcon("copy", { size: 14 }), h("span", { text: "Sao chép" }))));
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
    const prompts = getQuickPrompts(ctx);
    messageList.append(
      h("div", { class: "ai-welcome" },
        h("h2", { text: "Hỏi AI" }),
        h("p", {
          text: ctx.unit
            ? `Đang đọc ${getContextSummaryLabel(ctx)}. Đặt câu hỏi, dán ảnh (Ctrl+V) hoặc chọn gợi ý bên dưới.`
            : "Trợ lý học tập LabBook — hỗ trợ giải thích khái niệm, công thức và ảnh chụp bài tập."
        }),
        h("div", { class: "ai-suggestions" },
          ...prompts.map(item => h("button", {
            class: "ai-suggestion",
            type: "button",
            text: item.label,
            onClick: () => {
              if (activeAbortController) return;
              composerInput.value = item.prompt;
              autoGrowInput();
              void handleSubmit();
            }
          }))))
    );
    return;
  }

  for (const msg of history) {
    messageList.append(renderMessageNode(msg));
  }
  scrollMessagesToBottom();
}

function updateComposerState() {
  if (!sendButton || !composerInput || !attachButton) return;
  const generating = Boolean(activeAbortController);
  const empty = !composerInput.value.trim() && pendingAttachments.length === 0;
  composerInput.disabled = generating;
  attachButton.disabled = generating;
  sendButton.disabled = !generating && empty;
  sendButton.classList.toggle("is-stop", generating);
  sendButton.textContent = generating ? "Dừng" : "Gửi";
  sendButton.setAttribute("aria-label", generating ? "Dừng sinh câu trả lời" : "Gửi câu hỏi");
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
  autoGrowInput();
  pendingAttachments = [];
  pendingSelection = "";
  closePopover();
  closeAttachMenu();
  setStatus("");
  renderContextArea();

  const unitId = activeUnitId();
  const abortController = new AbortController();
  activeAbortController = abortController;
  updateComposerState();

  const welcomeNode = messageList.querySelector(".ai-welcome");
  if (welcomeNode) welcomeNode.remove();

  messageList.append(renderMessageNode({
    role: "user",
    text: prompt,
    attachments
  }));

  const streamingContent = h("div", { class: "ai-message-content" },
    h("span", { class: "ai-typing-indicator", text: "Đang trả lời…" }));
  streamingMessageNode = h("article", { class: "ai-message assistant is-streaming" }, streamingContent);
  messageList.append(streamingMessageNode);
  scrollMessagesToBottom();

  try {
    await sendAIMessage({
      unitId,
      prompt,
      attachments,
      modelId: settings.modelId,
      maxOutputTokens: settings.maxOutputTokens,
      memoryTurns: settings.memoryTurns,
      includeContext: settings.includeContext,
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
    const msg = error.message || "Không thể nhận phản hồi từ Trợ lý AI.";
    setStatus(msg, true);
    toast(msg);
    if (streamingMessageNode) {
      streamingMessageNode.remove();
      streamingMessageNode = null;
    }
    composerInput.value = prompt;
    autoGrowInput();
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
  setStatus("Đang xử lý ảnh đính kèm…");
  const { added, errors } = await addAttachments(pendingAttachments, files);
  setStatus("");
  if (added.length) {
    pendingAttachments = [...pendingAttachments, ...added];
    renderContextArea();
    updateComposerState();
  }
  if (errors.length) {
    setStatus(errors[0], true);
    toast(errors[0]);
  }
}

function ensureGlobalConfigSynced() {
  if (globalConfigLoaded || !canUseAI()) return;
  globalConfigLoaded = true;
  void getGlobalAIConfig().then(config => {
    const saved = get(SETTINGS_KEY, null);
    if (!saved && config?.defaultModel) {
      settings.modelId = config.defaultModel;
      updateModelTrigger();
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
  applyFullscreenMode();
  topbarButton?.classList.add("is-active");
  topbarButton?.setAttribute("aria-expanded", "true");
  renderContextArea();
  renderMessages();
  updateComposerState();
  hideSelectionPopover();
  requestAnimationFrame(() => composerInput?.focus());
}

export function closeAIPanel() {
  if (!panelOpen) return;
  panelOpen = false;
  closePopover();
  closeAttachMenu();
  if (panelRoot) panelRoot.hidden = true;
  if (panelBackdrop) panelBackdrop.hidden = true;
  document.body.classList.remove("ai-panel-open", "ai-panel-fullscreen");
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
    autoGrowInput();
    updateComposerState();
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

  // Nút ô vuông có mũi tên chuyển Cạnh phải <-> Toàn màn hình trên PC
  expandButton = h("button", {
    class: "ai-icon-btn ai-expand-btn",
    type: "button",
    "aria-pressed": String(settings.fullscreenPc),
    onClick: () => {
      updateSettings({ fullscreenPc: !settings.fullscreenPc });
    }
  });

  const newChatButton = h("button", {
    class: "ai-icon-btn",
    type: "button",
    title: "Cuộc trò chuyện mới",
    "aria-label": "Cuộc trò chuyện mới",
    onClick: () => {
      if (activeAbortController) activeAbortController.abort();
      clearConversation(activeUnitId());
      setStatus("");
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

  messageList = h("div", {
    class: "ai-messages",
    role: "log",
    "aria-live": "polite",
    "aria-label": "Cuộc trò chuyện với trợ lý AI"
  });

  statusNode = h("p", { class: "ai-chat-status", "aria-live": "polite" });
  attachmentList = h("div", { class: "ai-attachment-list", hidden: true });
  contextChips = h("div", { class: "ai-context-chips" });
  contextStats = h("p", { class: "ai-context-stats" });
  contextArea = h("div", { class: "ai-context-area", hidden: true },
    attachmentList, contextChips, contextStats);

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

  cameraInput = h("input", {
    class: "visually-hidden",
    type: "file",
    accept: "image/*",
    capture: "environment",
    tabindex: "-1",
    "aria-label": "Chụp ảnh đính kèm",
    onChange: event => {
      void handleImageFiles(event.target.files);
      event.target.value = "";
    }
  });

  attachMenu = h("div", { class: "ai-attachment-menu", hidden: true },
    h("button", {
      class: "ai-attachment-action",
      type: "button",
      text: "Chọn ảnh",
      onClick: () => {
        closeAttachMenu();
        fileInput.click();
      }
    }),
    h("button", {
      class: "ai-attachment-action",
      type: "button",
      text: "Chụp ảnh",
      onClick: () => {
        closeAttachMenu();
        cameraInput.click();
      }
    }));

  attachButton = h("button", {
    class: "ai-tool-btn",
    type: "button",
    text: "+",
    "aria-label": `Đính kèm ảnh (tối đa ${MAX_ATTACHMENTS})`,
    "aria-haspopup": "menu",
    "aria-expanded": "false",
    title: `Đính kèm ảnh (tối đa ${MAX_ATTACHMENTS} ảnh) hoặc dán Ctrl+V`,
    onClick: event => {
      event.stopPropagation();
      closePopover();
      attachMenuOpen = !attachMenuOpen;
      attachMenu.hidden = !attachMenuOpen;
      attachButton.setAttribute("aria-expanded", String(attachMenuOpen));
    }
  });

  modelDot = h("span", { class: "ai-context-dot" });
  modelLabelNode = h("span", { class: "ai-model-trigger-label" });
  modelTrigger = h("button", {
    class: "ai-model-trigger",
    type: "button",
    "aria-haspopup": "dialog",
    "aria-expanded": "false",
    onClick: event => {
      event.stopPropagation();
      closeAttachMenu();
      popoverOpen = !popoverOpen;
      if (popoverOpen) renderPopover();
      popoverNode.hidden = !popoverOpen;
      updateModelTrigger();
    }
  }, modelDot, modelLabelNode);

  sendButton = h("button", {
    class: "ai-send-btn",
    type: "submit",
    text: "Gửi"
  });

  composerInput = h("textarea", {
    class: "ai-input",
    rows: "1",
    placeholder: "Hỏi về bài học hoặc công thức…",
    "aria-label": "Nhập câu hỏi cho AI",
    onInput: () => {
      autoGrowInput();
      updateComposerState();
    }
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

  const composerForm = h("form", {
    class: "ai-composer",
    onSubmit: event => {
      event.preventDefault();
      void handleSubmit();
    }
  },
  composerInput,
  fileInput,
  cameraInput,
  h("div", { class: "ai-composer-tools" },
    attachButton,
    attachMenu,
    modelTrigger,
    sendButton));

  popoverNode = h("section", {
    class: "ai-popover",
    role: "dialog",
    "aria-label": "Cài đặt model và ngữ cảnh",
    hidden: true
  });

  const header = h("header", { class: "ai-panel-header" },
    h("div", { class: "ai-panel-header-inner" },
      h("div", { class: "ai-panel-title" },
        svgIcon("sparkles", { size: 17 }),
        h("h2", { text: "Hỏi AI" })),
      h("div", { class: "ai-panel-header-actions" },
        expandButton,
        newChatButton,
        closeButton)));

  const dock = h("div", { class: "ai-dock" },
    h("div", { class: "ai-dock-inner" },
      statusNode,
      contextArea,
      composerForm));

  panelRoot = h("aside", {
    id: "ai-panel",
    class: "ai-panel",
    role: "dialog",
    "aria-label": "Trợ lý AI LabBook",
    hidden: true
  },
  header,
  h("div", { class: "ai-body-shell" },
    messageList,
    dock,
    popoverNode));

  panelRoot.addEventListener("click", event => {
    if (popoverOpen && !popoverNode.contains(event.target) && !modelTrigger.contains(event.target)) {
      closePopover();
    }
    if (attachMenuOpen && !attachMenu.contains(event.target) && !attachButton.contains(event.target)) {
      closeAttachMenu();
    }
  });

  applyFullscreenMode();
  updateModelTrigger();
  updateComposerState();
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
    onMouseDown: event => { event.preventDefault(); },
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
      if (event.key !== "Escape") return;
      if (popoverOpen) {
        event.preventDefault();
        closePopover();
      } else if (attachMenuOpen) {
        event.preventDefault();
        closeAttachMenu();
      } else if (panelOpen) {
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
        renderContextArea();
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
