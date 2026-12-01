import { getUnit, saveUnit } from "../../data/units.js";
import { MAX_UNIT_BYTES } from "../../config/constants.js";
import { validateUnit } from "../../schema/validator.js";
import { h, clear, toast } from "../dom.js";

const MODE_LABELS = {
  lecture: "Bài giảng",
  practice: "Luyện tập",
  assignment: "Bài tập",
  sop: "Quy trình",
  cyberbook: "Định dạng dự phòng",
  test: "Định dạng dự phòng",
  highend_test: "Định dạng dự phòng",
  ebook_outsource: "Định dạng dự phòng"
};

const SAMPLE_FILES = {
  "hpt-c02-showcase": "examples/hpt-c02-showcase.json",
  "hpt-c02-u01": "examples/hpt-c02-u01.json",
  "hvc-c01-u01": "examples/hvc-c01-u01.json"
};
const BLOCK_LABELS = {
  text: "Văn bản",
  callout: "Ghi chú",
  formula: "Công thức",
  steps: "Các bước",
  quiz: "Câu hỏi",
  image: "Hình ảnh",
  qa_reveal: "Tự luận mở tầng",
  tabs_group: "Nhóm tab con",
  key_points: "Ý chính cốt lõi"
};

function stripFirestoreMetadata(unit) {
  const clean = { ...unit };
  delete clean.updatedAt;
  delete clean.updatedBy;
  return clean;
}

function blockSummary(blocks) {
  const counts = new Map();
  for (const block of blocks) {
    const label = BLOCK_LABELS[block.type] || "Khối dự phòng";
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  if (!counts.size) return "Chưa có khối nội dung";
  return [...counts].map(([type, count]) => `${type}${count > 1 ? ` ×${count}` : ""}`).join(" · ");
}

export function renderImporter(unitId, currentUser, { refreshCatalog = async () => {} } = {}) {
  const editingId = unitId || null;
  let loadingEdit = Boolean(editingId);
  let editError = null;
  let saving = false;
  let validationResult = null;
  let validationTimer = null;

  const root = h("section", { class: "json-studio", "aria-label": "JSON Studio" });
  const editNotice = h("div", { class: "edit-notice", hidden: !editingId },
    h("span", { text: editingId ? `Đang chỉnh sửa: ${editingId}` : "" }),
    editingId ? h("a", { href: "#/admin/import", text: "Chuyển sang tạo bài mới" }) : null);
  const loadError = h("div", { class: "empty-state admin-empty", role: "alert", hidden: true });

  const fileInput = h("input", {
    class: "visually-hidden",
    type: "file",
    accept: ".json,application/json",
    tabindex: "-1",
    "aria-label": "Chọn tệp JSON",
    onChange: event => { void readFile(event); }
  });
  const sampleSelect = h("select", {
    class: "secondary-button",
    "aria-label": "Nạp bài mẫu",
    onChange: event => { void loadSample(event.target.value); }
  },
  h("option", { value: "", text: "Nạp bài mẫu..." }),
  h("option", { value: "hpt-c02-showcase", text: "Showcase Hóa phân tích (5 mục)" }),
  h("option", { value: "hpt-c02-u01", text: "Chuẩn độ axit yếu" }),
  h("option", { value: "hvc-c01-u01", text: "Pha dung dịch chuẩn" }));
  const formatButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Định dạng đẹp",
    onClick: formatJson
  });
  const clearButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Xóa trắng",
    onClick: clearEditor
  });
  const toolbar = h("div", { class: "studio-toolbar" },
    h("button", {
      class: "secondary-button",
      type: "button",
      text: "Tải tệp .json",
      onClick: () => fileInput.click()
    }),
    sampleSelect,
    formatButton,
    clearButton,
    fileInput);

  const textarea = h("textarea", {
    class: "json-editor",
    rows: "24",
    spellcheck: "false",
    "aria-label": "Soạn thảo JSON bài giảng",
    placeholder: "Dán JSON bài giảng tại đây...",
    onInput: scheduleValidation
  });
  textarea.disabled = loadingEdit;

  const byteMeter = h("div", {
    class: "byte-meter",
    role: "meter",
    "aria-label": "Dung lượng JSON",
    "aria-valuemin": "0",
    "aria-valuemax": String(MAX_UNIT_BYTES),
    "aria-valuenow": "0"
  }, h("span", { class: "byte-meter-fill" }));
  const byteLabel = h("p", { class: "byte-label", text: `0.0 KB / ${MAX_UNIT_BYTES / 1000} KB` });
  const validationStatus = h("p", { class: "validation-status", role: "status" });
  const errors = h("ul", { class: "validation-list validation-errors" });
  const warnings = h("ul", { class: "validation-list validation-warnings" });
  const preview = h("div", { class: "structure-preview" });
  const checkButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Kiểm tra ngay",
    onClick: () => validateNow()
  });
  const saveStatus = h("p", { class: "save-status", role: "status" });
  const saveDraftButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Lưu nháp",
    onClick: () => { void save("draft"); }
  });
  const publishButton = h("button", {
    class: "primary-button",
    type: "button",
    text: "Lưu & Xuất bản",
    onClick: () => { void save("published"); }
  });
  const quickActions = h("div", { class: "saved-actions", hidden: true });
  const editorPane = h("section", { class: "studio-pane studio-editor-pane" },
    h("h2", { text: "Soạn thảo JSON" }),
    toolbar,
    textarea,
    h("div", { class: "studio-save-actions" }, checkButton, saveDraftButton, publishButton),
    saveStatus,
    quickActions);
  const feedbackPane = h("section", { class: "studio-pane studio-feedback-pane" },
    h("h2", { text: "Kiểm định & Xem trước" }),
    h("section", { class: "studio-validation", "aria-label": "Kết quả kiểm định" },
      byteLabel,
      byteMeter,
      validationStatus,
      h("h3", { text: "Lỗi" }),
      errors,
      h("h3", { text: "Cảnh báo" }),
      warnings),
    h("section", { class: "studio-preview", "aria-label": "Xem trước cấu trúc" },
      h("h3", { text: "Xem trước cấu trúc" }),
      preview));

  function updateSaveControls() {
    const disabled = loadingEdit || Boolean(editError) || saving || !validationResult?.ok;
    saveDraftButton.disabled = disabled;
    publishButton.disabled = disabled;
    checkButton.disabled = loadingEdit || Boolean(editError) || saving;
    saveStatus.textContent = saving ? "Đang lưu..." : "";
  }

  function renderValidation(result) {
    validationResult = result;
    const rawBytes = new TextEncoder().encode(textarea.value).length;
    const bytes = result.normalized ? result.bytes : rawBytes;
    const percentage = Math.min(100, bytes / MAX_UNIT_BYTES * 100);
    byteLabel.textContent = `${(bytes / 1000).toFixed(1)} KB / ${MAX_UNIT_BYTES / 1000} KB`;
    byteMeter.setAttribute("aria-valuenow", String(bytes));
    byteMeter.classList.toggle("byte-meter-warning", bytes > MAX_UNIT_BYTES * .8 && bytes <= MAX_UNIT_BYTES);
    byteMeter.classList.toggle("byte-meter-error", bytes > MAX_UNIT_BYTES);
    byteMeter.querySelector(".byte-meter-fill").style.width = `${percentage}%`;

    clear(errors);
    clear(warnings);
    for (const item of result.errors) {
      errors.append(h("li", {},
        h("code", { text: item.path }),
        h("span", { text: item.message })));
    }
    for (const item of result.warnings) {
      warnings.append(h("li", {},
        h("code", { text: item.path }),
        h("span", { text: item.message })));
    }
    validationStatus.className = `validation-status ${result.ok ? "validation-ok" : "validation-invalid"}`;
    validationStatus.textContent = result.ok
      ? "JSON hợp lệ và sẵn sàng lưu."
      : `Có ${result.errors.length} lỗi cần sửa trước khi lưu.`;

    clear(preview);
    if (result.ok) {
      const unit = result.normalized;
      preview.append(
        h("p", { class: "preview-taxonomy", text: `${unit.subject.title} → ${unit.chapter.title}` }),
        h("p", { class: "preview-unit-title", text: `${unit.code} · ${unit.title}` }),
        h("span", { class: "unit-mode", text: MODE_LABELS[unit.mode] || unit.mode }),
        h("p", { class: "preview-section-count", text: `${unit.sections.length} mục con` }),
        h("ol", { class: "preview-sections" }, ...unit.sections.map(section =>
          h("li", { class: "preview-section" },
            h("span", { class: "section-label-chip", text: section.label }),
            h("strong", { text: section.title }),
            h("span", { class: "preview-block-summary", text: blockSummary(section.blocks) }))))
      );
    } else {
      preview.append(h("p", { class: "admin-state-message", text: "Cấu trúc xem trước sẽ hiển thị khi JSON hợp lệ." }));
    }
    updateSaveControls();
  }

  function validateNow() {
    let result = validateUnit(textarea.value);
    if (editingId && result.normalized && result.normalized.id !== editingId) {
      result = {
        ...result,
        ok: false,
        errors: [...result.errors, {
          path: "id",
          message: "Không thể đổi mã bài khi chỉnh sửa; hãy tạo bài mới nếu cần mã khác."
        }]
      };
    }
    renderValidation(result);
    return result;
  }

  function scheduleValidation() {
    if (validationTimer) window.clearTimeout(validationTimer);
    validationTimer = window.setTimeout(() => {
      validationTimer = null;
      validateNow();
    }, 300);
  }

  function formatJson() {
    try {
      textarea.value = JSON.stringify(JSON.parse(textarea.value), null, 2);
      validateNow();
    } catch (error) {
      toast(`JSON sai cú pháp: ${error.message}`);
    }
  }

  function clearEditor() {
    textarea.value = "";
    quickActions.hidden = true;
    validateNow();
    textarea.focus();
  }

  async function readFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      textarea.value = await file.text();
      quickActions.hidden = true;
      validateNow();
      toast(`Đã nạp ${file.name}.`);
    } catch (error) {
      toast(`Không thể đọc tệp JSON: ${error.message}`);
    } finally {
      event.target.value = "";
    }
  }

  async function loadSample(id) {
    if (!SAMPLE_FILES[id]) return;
    try {
      const response = await fetch(SAMPLE_FILES[id]);
      if (!response.ok) throw new Error(`Tải bài mẫu thất bại (${response.status}).`);
      const sample = await response.json();
      textarea.value = JSON.stringify(sample, null, 2);
      quickActions.hidden = true;
      validateNow();
      toast("Đã nạp bài mẫu.");
    } catch (error) {
      toast(error.message || "Không thể nạp bài mẫu.");
    } finally {
      sampleSelect.value = "";
    }
  }

  async function save(status) {
    const result = validateNow();
    if (!result.ok || saving || loadingEdit || editError) return;
    saving = true;
    updateSaveControls();
    const payload = { ...result.normalized, status };
    try {
      const saved = await saveUnit(payload, currentUser);
      textarea.value = JSON.stringify(saved.unit, null, 2);
      validateNow();
      quickActions.hidden = false;
      clear(quickActions);
      quickActions.append(
        h("a", {
          class: "secondary-button",
          href: `#/u/${encodeURIComponent(saved.unit.id)}/0`,
          text: "Mở bài vừa lưu"
        }),
        h("a", {
          class: "secondary-button",
          href: "#/admin",
          text: "Về danh sách"
        }));
      let refreshError = null;
      try {
        await refreshCatalog();
      } catch (error) {
        refreshError = error;
      }
      const saveMessage = `Đã ${status === "published" ? "lưu và xuất bản" : "lưu bản nháp"} bài ${saved.unit.id}${saved.versioned ? "; đã lưu bản cũ vào lịch sử phiên bản" : ""}.`;
      toast(refreshError
        ? `${saveMessage} Không thể làm mới catalog: ${refreshError.message}`
        : saveMessage);
    } catch (error) {
      toast(error.message || "Không thể lưu bài giảng.");
    } finally {
      saving = false;
      updateSaveControls();
    }
  }

  root.append(
    editNotice,
    loadError,
    h("div", { class: "studio-layout" }, editorPane, feedbackPane)
  );
  validateNow();

  if (editingId) {
    getUnit(editingId)
      .then(unit => {
        if (!unit) {
          editError = `Không tìm thấy bài ${editingId}.`;
          loadError.replaceChildren(
            h("p", { text: editError }),
            h("a", { href: "#/admin", text: "Quay lại danh sách" }));
          loadError.hidden = false;
          return;
        }
        textarea.value = JSON.stringify(stripFirestoreMetadata(unit), null, 2);
      })
      .catch(error => {
        editError = error.message || `Không thể tải bài ${editingId}.`;
        loadError.replaceChildren(
          h("p", { text: editError }),
          h("a", { href: "#/admin", text: "Quay lại danh sách" }));
        loadError.hidden = false;
      })
      .finally(() => {
        loadingEdit = false;
        textarea.disabled = Boolean(editError);
        if (!editError) validateNow();
        else updateSaveControls();
      });
  }

  return root;
}
