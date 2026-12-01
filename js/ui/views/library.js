import { h, svgIcon } from "../dom.js";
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

function modeTone(mode) {
  if (mode === "practice" || mode === "assignment" || mode === "test" || mode === "highend_test") return "practice";
  if (mode === "sop") return "sop";
  return "lecture";
}

function getUnits(subject) {
  return (subject.chapters || []).flatMap(chapter =>
    (chapter.units || []).map(unit => ({ unit, subject, chapter })));
}

function totalUnitCount(catalog) {
  return catalog.reduce((count, subject) => count + getUnits(subject).length, 0);
}

function renderUnitCard({ unit }) {
  const tone = modeTone(unit.mode);
  const summary = unit.summary
    ? h("span", { class: "unit-summary", text: unit.summary })
    : null;
  return h("a", {
    class: `unit-card unit-card-${tone}`,
    href: `#/u/${encodeURIComponent(unit.id)}/0`
  },
  h("span", { class: "unit-card-badges" },
    h("span", { class: "unit-code-badge", text: unit.code || "—" }),
    h("span", { class: `unit-mode unit-mode-${tone}`, text: MODE_LABELS[unit.mode] || "Bài học" })),
  h("span", { class: "unit-title", text: unit.title || "Chưa có tiêu đề" }),
  summary,
  h("span", { class: "unit-card-footer" },
    h("span", {
      class: "unit-section-count",
      text: `${unit.sectionCount ?? 0} mục`
    }),
    h("span", { class: "unit-card-arrow", "aria-hidden": "true" }, svgIcon("chevronRight", { size: 15 }))));
}

function renderEmptyMessage(message, isAdmin = false) {
  const children = [h("p", { text: message })];
  if (isAdmin) {
    children.push(h("a", {
      class: "primary-button",
      href: "#/admin/import",
      text: "Nhập bài giảng bằng JSON"
    }));
  }
  return h("div", { class: "empty-state library-empty" }, ...children);
}

export function renderLibrary(route, state, {
  catalog = [],
  loading = false,
  error = null,
  onRetry = () => {}
} = {}) {
  const subjectId = route.params.subjectId || null;
  const page = h("section", { class: "page", "aria-labelledby": "library-title" });
  let subject = null;
  if (subjectId) subject = catalog.find(item => item.id === subjectId) || null;

  if (subjectId && subject && !loading && !error) {
    page.append(h("nav", { class: "library-breadcrumb", "aria-label": "Điều hướng" },
      h("a", { href: "#/", text: "Tất cả môn học" }),
      h("span", { "aria-hidden": "true", text: "›" }),
      h("span", { text: subject.title })));
  }

  page.append(h("header", { class: "library-heading" },
    h("h1", { id: "library-title", text: subject && !loading ? subject.title : "Thư viện" })));

  if (loading) {
    page.append(h("div", { class: "library-loading", role: "status", text: "Đang tải thư viện..." }));
    return page;
  }

  if (error) {
    page.append(h("div", { class: "empty-state library-empty", role: "alert" },
      h("p", { text: `Không thể tải thư viện. ${error.message || "Vui lòng thử lại."}` }),
      h("button", {
        class: "secondary-button",
        type: "button",
        text: "Thử lại",
        onClick: onRetry
      })));
    return page;
  }

  if (subjectId && !subject) {
    page.append(renderEmptyMessage("Không tìm thấy môn học này."));
    page.append(h("p", {}, h("a", { href: "#/", text: "Quay lại tất cả môn học" })));
    return page;
  }

  if (totalUnitCount(catalog) === 0) {
    page.append(renderEmptyMessage("Thư viện chưa có bài học nào", state.isAdmin));
    return page;
  }

  const subjects = subject ? [subject] : catalog;
  const availableModes = [...new Set(subjects.flatMap(item =>
    getUnits(item).map(({ unit }) => unit.mode).filter(Boolean)))];
  let selectedMode = "all";
  let query = "";

  const subjectGroup = h("div", { class: "filter-group", role: "group", "aria-label": "Lọc theo môn học" },
    h("span", { class: "filter-label", text: "Môn học" }),
    h("a", {
      class: "filter-chip",
      href: "#/",
      "aria-current": subjectId ? undefined : "page",
      text: "Tất cả"
    }),
    ...catalog.map(item => h("a", {
      class: "filter-chip",
      href: `#/s/${encodeURIComponent(item.id)}`,
      "aria-current": item.id === subjectId ? "page" : undefined,
      text: item.title
    })));
  const filters = h("div", { class: "library-filters" }, subjectGroup);
  const modeButtons = [];

  if (availableModes.length >= 2) {
    const modeGroup = h("div", { class: "filter-group", role: "group", "aria-label": "Lọc theo định dạng" });
    modeGroup.append(h("span", { class: "filter-label", text: "Định dạng" }));
    const addModeButton = (value, label) => {
      const button = h("button", {
        class: "filter-chip",
        type: "button",
        "aria-pressed": value === selectedMode,
        text: label,
        onClick: () => {
          selectedMode = value;
          for (const item of modeButtons) {
            item.setAttribute("aria-pressed", String(item.dataset.mode === selectedMode));
          }
          renderResults();
        }
      });
      button.dataset.mode = value;
      modeButtons.push(button);
      modeGroup.append(button);
    };
    addModeButton("all", "Tất cả định dạng");
    for (const mode of availableModes) {
      addModeButton(mode, MODE_LABELS[mode] || "Bài học");
    }
    filters.append(modeGroup);
  }

  const input = h("input", {
    type: "search",
    placeholder: "Lọc theo tiêu đề, mã hoặc thẻ",
    "aria-label": "Lọc nhanh bài học theo tiêu đề, mã hoặc thẻ",
    onInput: event => {
      query = event.target.value;
      renderResults();
    }
  });
  filters.append(h("label", { class: "library-quick-filter" },
    h("span", { text: "Lọc nhanh" }),
    input));

  const results = h("div", { class: "library-results", "aria-live": "polite" });
  function renderResults() {
    while (results.firstChild) results.removeChild(results.firstChild);
    const normalizedQuery = normalizeText(query.trim());
    const visible = [];

    for (const item of subjects) {
      const chapters = (item.chapters || []).map(chapter => ({
        ...chapter,
        units: (chapter.units || []).filter(unit => {
          if (selectedMode !== "all" && unit.mode !== selectedMode) return false;
          if (!normalizedQuery) return true;
          const fields = [unit.title, unit.code, ...(unit.tags || [])];
          return fields.some(field => normalizeText(field).includes(normalizedQuery));
        })
      })).filter(chapter => chapter.units.length > 0);
      if (chapters.length) visible.push({ subject: item, chapters });
    }

    if (!visible.length) {
      results.append(renderEmptyMessage("Không tìm thấy bài học phù hợp."));
      return;
    }

    for (const group of visible) {
      const subjectSection = h("section", { class: "library-subject" });
      if (!subject) subjectSection.append(h("h2", { text: group.subject.title }));
      for (const chapter of group.chapters) {
        subjectSection.append(h("section", { class: "library-chapter" },
          h("div", { class: "library-chapter-head" },
            h("h3", { text: chapter.title }),
            h("span", { class: "library-chapter-count", text: `${chapter.units.length} bài` })),
          h("div", { class: "unit-grid" }, ...chapter.units.map(unit =>
            renderUnitCard({ unit, subject: group.subject, chapter })))));
      }
      results.append(subjectSection);
    }
  }

  page.append(filters, results);
  renderResults();
  return page;
}
