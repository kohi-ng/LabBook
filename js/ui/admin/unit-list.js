import { getUnit, listAllUnitsForAdmin, deleteUnit as removeUnit } from "../../data/units.js";
import { validateUnit } from "../../schema/validator.js";
import { h, clear, toast } from "../dom.js";
import { normalizeText } from "../search-modal.js";

const MODE_LABELS = {
  lecture: "Bài giảng",
  practice: "Luyện tập",
  assignment: "Bài tập",
  sop: "Quy trình",
  cyberbook: "Bài giảng",
  test: "Luyện tập",
  highend_test: "Luyện tập",
  ebook_outsource: "Bài giảng"
};

function subjectKey(unit) {
  return unit.subject?.id || "";
}

function renderUnitCard(unit, actions) {
  const status = unit.status === "published" ? "published" : "draft";
  return h("article", { class: "admin-unit-card" },
    h("div", { class: "admin-unit-info" },
      h("div", { class: "admin-unit-heading" },
        h("span", { class: "unit-code", text: unit.code || "—" }),
        h("h2", { text: unit.title || "Chưa có tiêu đề" }),
        h("span", {
          class: `status-badge status-badge-${status}`,
          text: status === "published" ? "Đã xuất bản" : "Nháp"
        })),
      h("p", {
        class: "admin-unit-taxonomy",
        text: `${unit.subject?.title || "Chưa phân môn"} · ${unit.chapter?.title || "Chưa phân chương"}`
      }),
      h("div", { class: "admin-unit-meta" },
        h("span", { class: "unit-mode", text: MODE_LABELS[unit.mode] || "Bài học" }),
        h("span", { class: "unit-section-count", text: `${unit.sectionCount ?? 0} mục` }),
        h("code", { class: "admin-unit-id", text: unit.id }))),
    h("div", { class: "admin-unit-actions" }, ...actions(unit)));
}

export function renderUnitList({ refreshCatalog = async () => {} } = {}) {
  const units = [];
  let loading = true;
  let error = null;
  let pendingDelete = null;
  let deleting = false;
  const root = h("section", { class: "admin-list", "aria-label": "Danh sách bài giảng" });
  const statusFilter = h("select", {
    class: "admin-filter-control",
    "aria-label": "Lọc theo trạng thái",
    onChange: renderList
  },
  h("option", { value: "all", text: "Tất cả trạng thái" }),
  h("option", { value: "published", text: "Đã xuất bản" }),
  h("option", { value: "draft", text: "Bản nháp" }));
  const subjectFilter = h("select", {
    class: "admin-filter-control",
    "aria-label": "Lọc theo môn học",
    onChange: renderList
  }, h("option", { value: "all", text: "Tất cả môn học" }));
  const quickFilter = h("input", {
    class: "admin-filter-control",
    type: "search",
    placeholder: "Tìm theo mã hoặc tiêu đề",
    "aria-label": "Tìm nhanh theo mã hoặc tiêu đề",
    onInput: renderList
  });
  const filters = h("div", { class: "admin-list-filters" },
    statusFilter, subjectFilter, quickFilter);
  const results = h("div", { class: "admin-unit-list", "aria-live": "polite" });
  const reloadButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Tải lại",
    onClick: () => { void loadUnits(); }
  });

  const dialogTitle = h("h2", { id: "delete-unit-title", text: "Xóa bài giảng?" });
  const dialogMessage = h("p", { class: "delete-dialog-message" });
  const cancelButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Hủy",
    onClick: () => dialog.close()
  });
  const confirmButton = h("button", {
    class: "danger-button",
    type: "button",
    text: "Xóa bài",
    onClick: () => { void confirmDelete(); }
  });
  const dialog = h("dialog", {
    class: "confirm-dialog",
    "aria-modal": "true",
    "aria-labelledby": "delete-unit-title"
  },
  dialogTitle,
  dialogMessage,
  h("div", { class: "dialog-actions" }, cancelButton, confirmButton));
  dialog.addEventListener("close", () => {
    if (!deleting) pendingDelete = null;
  });

  function updateSubjectFilter() {
    const selected = subjectFilter.value;
    const subjects = new Map();
    for (const unit of units) {
      if (unit.subject?.id) subjects.set(unit.subject.id, unit.subject.title || unit.subject.id);
    }
    subjectFilter.replaceChildren(h("option", { value: "all", text: "Tất cả môn học" }));
    for (const [id, title] of [...subjects].sort((a, b) => a[1].localeCompare(b[1], "vi"))) {
      subjectFilter.append(h("option", { value: id, text: title }));
    }
    if ([...subjects.keys()].includes(selected)) subjectFilter.value = selected;
  }

  function beginDelete(unit) {
    pendingDelete = unit;
    dialogMessage.replaceChildren(
      h("span", { text: `Bài “${unit.title || unit.id}” sẽ bị xóa khỏi thư viện.` }),
      h("code", { text: unit.id })
    );
    confirmButton.disabled = false;
    cancelButton.disabled = false;
    confirmButton.textContent = "Xóa bài";
    dialog.showModal();
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    const target = pendingDelete;
    deleting = true;
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    confirmButton.textContent = "Đang xóa...";
    try {
      await removeUnit(target.id);
      dialog.close();
      toast(`Đã xóa bài “${target.title || target.id}”.`);
      pendingDelete = null;
      await loadUnits();
      try {
        await refreshCatalog();
      } catch (refreshError) {
        toast(`Đã xóa bài nhưng không thể làm mới mục lục: ${refreshError.message}`);
      }
    } catch (deleteError) {
      toast(deleteError.message || "Không thể xóa bài giảng.");
    } finally {
      deleting = false;
      confirmButton.disabled = false;
      cancelButton.disabled = false;
      confirmButton.textContent = "Xóa bài";
    }
  }

  async function downloadUnit(unitId) {
    try {
      const unit = await getUnit(unitId);
      if (!unit) throw new Error(`Không tìm thấy bài ${unitId}.`);
      const validation = validateUnit(unit);
      if (!validation.ok) {
        const detail = validation.errors.map(item => `${item.path}: ${item.message}`).join("\n");
        throw new Error(`Không thể xuất JSON chưa hợp lệ:\n${detail}`);
      }
      const blob = new Blob([JSON.stringify(validation.normalized, null, 2)], {
        type: "application/json;charset=utf-8"
      });
      const url = URL.createObjectURL(blob);
      const link = h("a", { href: url, download: `${unitId}.json` });
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Đã tải ${unitId}.json.`);
    } catch (downloadError) {
      toast(downloadError.message || "Không thể tải JSON bài giảng.");
    }
  }

  function renderList() {
    clear(results);
    if (loading) {
      results.append(h("p", { class: "admin-state-message", role: "status", text: "Đang tải danh sách bài..." }));
      return;
    }
    if (error) {
      results.append(h("div", { class: "empty-state admin-empty", role: "alert" },
        h("p", { text: error.message || "Không thể tải danh sách bài giảng." }),
        h("button", {
          class: "secondary-button",
          type: "button",
          text: "Thử lại",
          onClick: () => { void loadUnits(); }
        })));
      return;
    }
    if (!units.length) {
      results.append(h("div", { class: "empty-state admin-empty" },
        h("p", { text: "Chưa có bài giảng nào." }),
        h("a", {
          class: "primary-button",
          href: "#/admin/import",
          text: "Nhập bài giảng đầu tiên"
        })));
      return;
    }

    const query = normalizeText(quickFilter.value.trim());
    const visible = units.filter(unit => {
      if (statusFilter.value !== "all" && unit.status !== statusFilter.value) return false;
      if (subjectFilter.value !== "all" && subjectKey(unit) !== subjectFilter.value) return false;
      if (!query) return true;
      return [unit.code, unit.title].some(value => normalizeText(value).includes(query));
    });

    if (!visible.length) {
      results.append(h("p", { class: "admin-state-message", text: "Không tìm thấy bài phù hợp với bộ lọc." }));
      return;
    }

    for (const unit of visible) {
      results.append(renderUnitCard(unit, item => [
        h("a", {
          class: "secondary-button admin-action",
          href: `#/u/${encodeURIComponent(item.id)}/0`,
          text: "Xem"
        }),
        h("a", {
          class: "secondary-button admin-action",
          href: `#/admin/import/${encodeURIComponent(item.id)}`,
          text: "Sửa JSON"
        }),
        h("button", {
          class: "secondary-button admin-action",
          type: "button",
          text: "Tải JSON",
          onClick: () => { void downloadUnit(item.id); }
        }),
        h("button", {
          class: "danger-button admin-action",
          type: "button",
          text: "Xóa",
          onClick: () => beginDelete(item)
        })
      ]));
    }
  }

  async function loadUnits() {
    loading = true;
    error = null;
    renderList();
    try {
      const loaded = await listAllUnitsForAdmin();
      units.splice(0, units.length, ...loaded);
      updateSubjectFilter();
    } catch (loadError) {
      error = loadError;
    } finally {
      loading = false;
      renderList();
    }
  }

  root.append(
    h("div", { class: "admin-list-toolbar" },
      h("p", { class: "admin-list-caption", text: "Quản lý bản nháp và bài đã xuất bản." }),
      reloadButton),
    filters,
    results,
    dialog
  );
  void loadUnits();
  return root;
}
