import { getUnit } from "../../data/units.js";
import { get, set } from "../../core/storage.js";
import { navigate } from "../../core/router.js";
import { clear, h } from "../dom.js";
import { renderBlock } from "../../render/registry.js";

const MODE_LABELS = {
  lecture: "Bài giảng",
  practice: "Luyện tập",
  assignment: "Bài tập",
  sop: "Quy trình",
  cyberbook: "Trình chiếu cơ bản",
  test: "Trình chiếu cơ bản",
  highend_test: "Trình chiếu cơ bản",
  ebook_outsource: "Tài liệu tham khảo"
};
const visitedByUnit = new Map();
let activeSubbarOwner = null;

function safeSectionIndex(value, sectionCount) {
  return Number.isInteger(value) && value >= 0 && value < sectionCount ? value : 0;
}

function unitRoute(unitId, index) {
  return `#/u/${encodeURIComponent(unitId)}/${index}`;
}

function getVisited(unitId) {
  if (!visitedByUnit.has(unitId)) visitedByUnit.set(unitId, new Set());
  return visitedByUnit.get(unitId);
}

function modeLabel(mode) {
  return MODE_LABELS[mode] || "Trình chiếu cơ bản";
}

function renderBlockList(unit, section, sectionIdx) {
  return h("div", { class: "lesson-blocks" },
    ...section.blocks.map((block, blockIndex) =>
      renderBlock(block, { unit, section, sectionIdx, blockIndex })));
}

function renderUnitHeader(unit) {
  const breadcrumb = h("nav", { class: "unit-breadcrumb", "aria-label": "Đường dẫn" },
    h("a", { href: "#/", text: "Thư viện" }),
    h("span", { "aria-hidden": "true", text: "›" }),
    h("a", {
      href: unit.subject?.id ? `#/s/${encodeURIComponent(unit.subject.id)}` : "#/",
      text: unit.subject?.title || "Môn học"
    }),
    h("span", { "aria-hidden": "true", text: "›" }),
    h("span", { text: unit.chapter?.title || "Chương" }));
  const tags = Array.isArray(unit.tags) && unit.tags.length
    ? h("ul", { class: "unit-tags", "aria-label": "Thẻ chủ đề" },
      ...unit.tags.map(tag => h("li", { text: tag })))
    : null;
  return h("header", { class: "unit-header" },
    breadcrumb,
    h("div", { class: "unit-badges" },
      h("span", { class: "unit-code", text: unit.code || "Bài học" }),
      h("span", { class: "unit-mode", text: modeLabel(unit.mode) })),
    h("h1", { text: unit.title || "Bài học" }),
    unit.summary ? h("p", { class: "unit-summary", text: unit.summary }) : null,
    tags);
}

function renderSection(unit, section, index) {
  return h("article", {
    class: "lesson-section",
    id: `unit-section-${index}`,
    "data-section-index": String(index),
    "aria-labelledby": `unit-section-title-${index}`
  },
  h("div", { class: "lesson-section-heading" },
    h("span", { class: "section-label-chip", text: section.label || String(index + 1) }),
    h("h2", { id: `unit-section-title-${index}`, text: section.title })),
  renderBlockList(unit, section, index));
}

export function renderUnit(route, {
  isAdmin = false,
  onTocChange = () => {},
  unitReader = getUnit
} = {}) {
  const unitId = route.params.unitId;
  const subbar = document.getElementById("subbar");
  const ownerToken = {};
  let disposed = false;
  let loadedUnit = null;
  let activeIndex = 0;
  let viewMode = "single";
  let observer = null;
  let keydownHandler = null;
  let tabButtons = [];
  let activeCount = null;
  let progressFill = null;
  let progressTrack = null;
  let previousButton = null;
  let nextButton = null;
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const root = h("section", { class: "page page-unit" });

  activeSubbarOwner = ownerToken;
  document.body.classList.add("unit-view-active");
  clear(subbar);
  root.append(h("div", {
    class: "unit-state",
    role: "status",
    text: "Đang tải bài học..."
  }));

  function clearOwnedSubbar() {
    if (activeSubbarOwner !== ownerToken) return;
    clear(subbar);
    activeSubbarOwner = null;
  }

  function notifyToc() {
    if (!loadedUnit || disposed) return;
    onTocChange({
      unit: loadedUnit,
      activeSectionIdx: activeIndex,
      viewMode,
      onSectionSelect: index => scrollToSection(index)
    });
  }

  function selectSection(index) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    navigate(unitRoute(unitId, index));
  }

  function updateActiveSection(index, { centerTab = false } = {}) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    activeIndex = index;
    getVisited(unitId).add(index);
    tabButtons.forEach((button, tabIndex) => {
      const active = tabIndex === index;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.setAttribute("tabindex", active ? "0" : "-1");
      const indicator = button.querySelector(".unit-tab-visited");
      if (indicator) indicator.hidden = active || !getVisited(unitId).has(tabIndex);
    });
    if (activeCount) activeCount.textContent = `${index + 1}/${loadedUnit.sections.length}`;
    if (progressFill) {
      progressFill.style.width = `${((index + 1) / loadedUnit.sections.length) * 100}%`;
    }
    if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(index + 1));
    if (previousButton) previousButton.disabled = index === 0;
    if (nextButton) nextButton.disabled = index === loadedUnit.sections.length - 1;
    if (centerTab) {
      tabButtons[index]?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
    }
    notifyToc();
  }

  function scrollToSection(index) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    const section = root.querySelector(`#unit-section-${index}`);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    updateActiveSection(index, { centerTab: true });
  }

  function buildSubbar() {
    const sections = loadedUnit.sections;
    previousButton = h("button", {
      class: "unit-subbar-arrow",
      type: "button",
      "aria-label": "Mục trước",
      text: "‹",
      onClick: () => selectSection(activeIndex - 1)
    });
    nextButton = h("button", {
      class: "unit-subbar-arrow",
      type: "button",
      "aria-label": "Mục tiếp",
      text: "›",
      onClick: () => selectSection(activeIndex + 1)
    });
    const tabs = h("div", {
      class: "unit-tab-list",
      role: "tablist",
      "aria-label": "Các mục bài học"
    });
    tabButtons = sections.map((section, index) => {
      const button = h("button", {
        class: "unit-tab",
        type: "button",
        role: "tab",
        "aria-label": `${index + 1}: ${section.title}`,
        "aria-controls": `unit-section-${index}`,
        tabindex: index === activeIndex ? "0" : "-1",
        "aria-selected": "false",
        onClick: () => selectSection(index)
      },
      h("span", { class: "unit-tab-label", text: section.label || String(index + 1) }),
      h("span", {
        class: "unit-tab-visited",
        "aria-label": "Đã ghé qua",
        hidden: !getVisited(unitId).has(index)
      }));
      tabs.append(button);
      return button;
    });
    activeCount = h("span", { class: "unit-section-count", "aria-live": "polite" });
    progressFill = h("span", { class: "unit-progress-fill" });
    progressTrack = h("div", {
      class: "unit-progress-track",
      role: "progressbar",
      "aria-label": "Tiến độ bài học",
      "aria-valuemin": "0",
      "aria-valuemax": String(sections.length),
      "aria-valuenow": "1"
    }, progressFill);
    const nav = h("div", { class: "unit-subbar-nav" },
      previousButton, tabs, activeCount, nextButton);
    tabs.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const currentIndex = tabButtons.indexOf(event.target);
      if (currentIndex < 0) return;
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex = (currentIndex + direction + tabButtons.length) % tabButtons.length;
      event.preventDefault();
      event.stopPropagation();
      tabButtons[nextIndex].focus();
      selectSection(nextIndex);
    });
    const bar = h("div", { class: "unit-subbar-content" }, nav, progressTrack);
    clear(subbar);
    subbar.append(bar);
    subbar.hidden = false;
    updateActiveSection(activeIndex, { centerTab: true });
  }

  function renderDraftNotice() {
    if (loadedUnit.status !== "draft" || !isAdmin) return null;
    return h("aside", { class: "unit-draft-notice", role: "status" },
      h("span", { text: "Bản nháp — Chỉ quản trị viên nhìn thấy" }),
      h("a", {
        class: "secondary-button",
        href: `#/admin/import/${encodeURIComponent(unitId)}`,
        text: "Sửa JSON"
      }));
  }

  function renderModeToggle() {
    if (!desktopQuery.matches) {
      return h("p", { class: "view-mode-mobile", text: "Đang xem từng mục để đọc gọn trên thiết bị di động." });
    }
    const singleButton = h("button", {
      class: "view-mode-button",
      type: "button",
      "aria-pressed": String(viewMode === "single"),
      text: "Từng mục",
      onClick: () => setViewMode("single")
    });
    const allButton = h("button", {
      class: "view-mode-button",
      type: "button",
      "aria-pressed": String(viewMode === "all"),
      text: "Toàn bài",
      onClick: () => setViewMode("all")
    });
    return h("div", {
      class: "view-mode-toggle",
      role: "group",
      "aria-label": "Chế độ xem bài học"
    }, singleButton, allButton);
  }

  function renderSectionNavigation() {
    const sections = loadedUnit.sections;
    const previousSection = sections[activeIndex - 1];
    const nextSection = sections[activeIndex + 1];
    const previous = h("button", {
      class: "secondary-button section-navigation-button",
      type: "button",
      disabled: !previousSection,
      text: previousSection
        ? `← Mục trước · ${previousSection.title}`
        : "← Mục trước",
      onClick: () => selectSection(activeIndex - 1)
    });
    const next = nextSection
      ? h("button", {
        class: "primary-button section-navigation-button",
        type: "button",
        text: `Mục tiếp · ${nextSection.title} →`,
        onClick: () => selectSection(activeIndex + 1)
      })
      : h("a", {
        class: "primary-button section-navigation-button",
        href: loadedUnit.subject?.id ? `#/s/${encodeURIComponent(loadedUnit.subject.id)}` : "#/",
        text: "Hoàn tất · Về Thư viện"
      });
    return h("nav", { class: "section-navigation", "aria-label": "Điều hướng mục" }, previous, next);
  }

  function startFullViewObserver() {
    observer?.disconnect();
    observer = null;
    if (viewMode !== "all" || !("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      updateActiveSection(Number(visible[0].target.dataset.sectionIndex));
    }, {
      rootMargin: "-120px 0px -65% 0px",
      threshold: 0
    });
    root.querySelectorAll(".lesson-section").forEach(section => observer.observe(section));
  }

  function renderContent() {
    if (!loadedUnit || disposed) return;
    observer?.disconnect();
    observer = null;
    clear(root);
    const sections = loadedUnit.sections;
    const safeIndex = safeSectionIndex(activeIndex, sections.length);
    activeIndex = safeIndex;
    const content = viewMode === "all"
      ? h("div", { class: "lesson-sections lesson-sections-all" },
        ...sections.map((section, index) => renderSection(loadedUnit, section, index)))
      : h("div", { class: "lesson-sections lesson-sections-single" },
        renderSection(loadedUnit, sections[activeIndex], activeIndex),
        renderSectionNavigation());
    root.append(
      renderDraftNotice(),
      renderUnitHeader(loadedUnit),
      renderModeToggle(),
      content
    );
    notifyToc();
    startFullViewObserver();
    if (viewMode === "all" && activeIndex > 0) {
      requestAnimationFrame(() => scrollToSection(activeIndex));
    }
  }

  function setViewMode(mode) {
    if (mode !== "single" && mode !== "all") return;
    if (mode === "all" && !desktopQuery.matches) return;
    viewMode = mode;
    set("unit_view_mode", viewMode);
    renderContent();
  }

  function handleBreakpointChange() {
    if (!loadedUnit) return;
    const wantsFull = loadedUnit.mode === "ebook_outsource" || get("unit_view_mode", "single") === "all";
    const nextMode = desktopQuery.matches && wantsFull ? "all" : "single";
    if (nextMode !== viewMode) {
      viewMode = nextMode;
      renderContent();
    }
  }

  function onKeydown(event) {
    if (!loadedUnit || viewMode !== "single" || !window.matchMedia("(min-width: 1024px)").matches) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const target = event.target;
    if (target instanceof Element &&
        target.closest("input, textarea, select, button, [contenteditable='true']")) return;
    if (document.querySelector("dialog[open]")) return;
    const nextIndex = activeIndex + (event.key === "ArrowRight" ? 1 : -1);
    if (nextIndex < 0 || nextIndex >= loadedUnit.sections.length) return;
    event.preventDefault();
    selectSection(nextIndex);
  }

  function renderNotFound() {
    clear(root);
    clear(subbar);
    root.append(h("div", { class: "unit-state unit-not-found" },
      h("h1", { text: "Không tìm thấy bài học" }),
      h("p", { text: "Bài học này không tồn tại hoặc không còn được chia sẻ." }),
      h("a", { class: "primary-button", href: "#/", text: "Về Thư viện" })));
  }

  function renderLoadError(error) {
    clear(root);
    clear(subbar);
    root.append(h("div", { class: "unit-state unit-load-error", role: "alert" },
      h("h1", { text: "Không tải được bài học" }),
      h("p", { text: error.message || "Đã xảy ra lỗi khi tải bài học." }),
      h("button", {
        class: "secondary-button",
        type: "button",
        text: "Thử lại",
        onClick: () => { void loadUnit(true); }
      }),
      h("a", { class: "unit-state-link", href: "#/", text: "Về Thư viện" })));
  }

  async function loadUnit(forceRefresh = false) {
    if (disposed) return;
    clear(root);
    root.append(h("div", {
      class: "unit-state",
      role: "status",
      text: "Đang tải bài học..."
    }));
    try {
      const unit = await unitReader(unitId, { forceRefresh });
      if (disposed) return;
      if (!unit) {
        renderNotFound();
        return;
      }
      if (!Array.isArray(unit.sections) || unit.sections.length === 0) {
        renderLoadError(new Error("Bài học chưa có mục nội dung hợp lệ."));
        return;
      }
      loadedUnit = unit;
      const requestedIndex = route.params.sectionIdx;
      activeIndex = safeSectionIndex(requestedIndex, unit.sections.length);
      if (requestedIndex !== null && activeIndex !== requestedIndex) {
        navigate(unitRoute(unitId, activeIndex));
        return;
      }
      const savedMode = get("unit_view_mode", "single");
      viewMode = desktopQuery.matches &&
        (unit.mode === "ebook_outsource" || savedMode === "all")
        ? "all"
        : "single";
      getVisited(unitId).add(activeIndex);
      buildSubbar();
      renderContent();
      if (route.params.sectionIdx === null && viewMode === "all" && activeIndex > 0) {
        requestAnimationFrame(() => scrollToSection(activeIndex));
      }
    } catch (error) {
      if (!disposed) renderLoadError(error);
    }
  }

  keydownHandler = onKeydown;
  document.addEventListener("keydown", keydownHandler);
  desktopQuery.addEventListener("change", handleBreakpointChange);
  void loadUnit();

  return {
    element: root,
    cleanup() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      document.removeEventListener("keydown", keydownHandler);
      desktopQuery.removeEventListener("change", handleBreakpointChange);
      clearOwnedSubbar();
      document.body.classList.remove("unit-view-active");
      onTocChange(null);
    }
  };
}
