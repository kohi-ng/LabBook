import { getUnit } from "../../data/units.js";
import { get, set } from "../../core/storage.js";
import { canUseAI } from "../../core/auth.js";
import { navigate } from "../../core/router.js";
import { setLessonContext } from "../../ai/context.js";
import { openAIWithPrompt } from "../../ai/ui.js";
import { clear, h, svgIcon } from "../dom.js";
import { isSidebarCollapsed, setSidebarCollapsed } from "../shell.js";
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

function modeTone(mode) {
  if (mode === "practice" || mode === "assignment" || mode === "test" || mode === "highend_test") return "practice";
  if (mode === "sop") return "sop";
  return "lecture";
}

function computeUnitStats(unit) {
  const sections = Array.isArray(unit.sections) ? unit.sections : [];
  let words = 0;
  let exerciseCount = 0;
  const countWords = str => {
    if (typeof str !== "string") return;
    const trimmed = str.trim();
    if (trimmed) words += trimmed.split(/\s+/).length;
  };
  countWords(unit.title);
  countWords(unit.summary);
  for (const section of sections) {
    countWords(section.title);
    for (const block of section.blocks || []) {
      if (block.type === "quiz" || block.type === "qa_reveal") exerciseCount += 1;
      countWords(block.body);
      countWords(block.question);
      countWords(block.shortAnswer);
      countWords(block.detail);
      countWords(block.explanation);
      if (Array.isArray(block.items)) {
        for (const item of block.items) {
          countWords(item.heading);
          countWords(item.text);
          countWords(item.note);
        }
      }
      if (Array.isArray(block.tabs)) {
        for (const tab of block.tabs) {
          countWords(tab.label);
          countWords(tab.body);
          countWords(tab.note);
        }
      }
    }
  }
  const minutes = Math.max(2, Math.round(words / 180));
  return { sectionCount: sections.length, minutes, exerciseCount };
}

function sectionKind(unit, section) {
  const blocks = Array.isArray(section.blocks) ? section.blocks : [];
  const hasExercise = blocks.some(b => b.type === "quiz" || b.type === "qa_reveal");
  const hasSteps = blocks.some(b => b.type === "steps");
  if (hasExercise || unit.mode === "practice" || unit.mode === "assignment") {
    return { cls: "section-kind-exercise", label: "Thực hành · Bài tập" };
  }
  if (hasSteps || unit.mode === "sop") {
    return { cls: "section-kind-sop", label: "Quy trình · Thao tác" };
  }
  return { cls: "section-kind-theory", label: "Lý thuyết" };
}

function renderBlockList(unit, section, sectionIdx) {
  const aiAllowed = canUseAI();
  return h("div", { class: "lesson-blocks" },
    ...section.blocks.map((block, blockIndex) =>
      renderBlock(block, {
        unit,
        section,
        sectionIdx,
        blockIndex,
        canUseAI: aiAllowed,
        onAskAI: openAIWithPrompt
      })));
}

function renderUnitHeader(unit) {
  const tone = modeTone(unit.mode);
  const stats = computeUnitStats(unit);
  const breadcrumb = h("nav", { class: "unit-breadcrumb", "aria-label": "Đường dẫn" },
    h("a", { href: "#/", text: "Thư viện" }),
    h("span", { "aria-hidden": "true", text: "›" }),
    h("a", {
      href: unit.subject?.id ? `#/s/${encodeURIComponent(unit.subject.id)}` : "#/",
      text: unit.subject?.title || "Môn học"
    }),
    h("span", { "aria-hidden": "true", text: "›" }),
    h("span", { text: unit.chapter?.title || "Chương" }));

  const metaItems = [
    `${stats.sectionCount} mục`,
    `~${stats.minutes} phút đọc`
  ];
  if (stats.exerciseCount > 0) {
    metaItems.push(`${stats.exerciseCount} câu hỏi / bài tập`);
  }

  const tags = Array.isArray(unit.tags) && unit.tags.length
    ? h("ul", { class: "unit-tags", "aria-label": "Thẻ chủ đề" },
      ...unit.tags.map(tag => h("li", { text: tag })))
    : null;

  return h("header", { class: `unit-header unit-hero unit-hero-${tone}` },
    breadcrumb,
    h("div", { class: "unit-badges" },
      h("span", { class: "unit-code-badge", text: unit.code || "Bài học" }),
      h("span", { class: `unit-mode unit-mode-${tone}`, text: modeLabel(unit.mode) })),
    h("h1", { text: unit.title || "Bài học" }),
    unit.summary ? h("p", { class: "unit-summary", text: unit.summary }) : null,
    h("div", { class: "unit-hero-meta" },
      ...metaItems.map(text => h("span", { class: "unit-meta-pill", text }))),
    tags);
}

function renderSection(unit, section, index, { animate = false } = {}) {
  const kind = sectionKind(unit, section);
  const partNumber = `Phần ${String(index + 1).padStart(2, "0")}`;
  return h("article", {
    class: `lesson-section ${kind.cls}${animate ? " is-entering" : ""}`,
    id: `unit-section-${index}`,
    "data-section-index": String(index),
    "aria-labelledby": `unit-section-title-${index}`
  },
  h("header", { class: "lesson-section-heading" },
    h("div", { class: "lesson-section-kicker" },
      h("span", { class: "section-part-badge", text: partNumber }),
      h("span", { class: "section-kind-label", text: kind.label })),
    h("h2", { id: `unit-section-title-${index}`, text: section.title })),
  renderBlockList(unit, section, index));
}

function attachDragToScroll(strip, wrapper) {
  let pointerDown = false;
  let dragged = false;
  let startX = 0;
  let startScrollLeft = 0;
  let suppressNextClick = false;
  const DRAG_THRESHOLD = 6;

  function updateEdgeFades() {
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    wrapper.classList.toggle("can-scroll-left", strip.scrollLeft > 4);
    wrapper.classList.toggle("can-scroll-right", strip.scrollLeft < maxScroll - 4);
  }

  strip.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    pointerDown = true;
    dragged = false;
    startX = event.clientX;
    startScrollLeft = strip.scrollLeft;
  });

  const onMouseMove = event => {
    if (!pointerDown) return;
    const delta = event.clientX - startX;
    if (!dragged && Math.abs(delta) >= DRAG_THRESHOLD) {
      dragged = true;
      strip.classList.add("is-dragging");
    }
    if (dragged) {
      event.preventDefault();
      strip.scrollLeft = startScrollLeft - delta;
      updateEdgeFades();
    }
  };

  const onMouseUp = () => {
    if (!pointerDown) return;
    pointerDown = false;
    if (dragged) {
      suppressNextClick = true;
      strip.classList.remove("is-dragging");
      window.setTimeout(() => { suppressNextClick = false; }, 0);
    }
    dragged = false;
  };

  strip.addEventListener("click", event => {
    if (suppressNextClick) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  strip.addEventListener("scroll", updateEdgeFades, { passive: true });
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("resize", updateEdgeFades, { passive: true });
  requestAnimationFrame(updateEdgeFades);

  return {
    updateEdgeFades,
    destroy() {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("resize", updateEdgeFades);
    }
  };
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
  let sidebarListener = null;
  let dragController = null;
  let tabStrip = null;
  let tabButtons = [];
  let activeCount = null;
  let progressFill = null;
  let progressTrack = null;
  let previousButton = null;
  let nextButton = null;
  let focusButton = null;
  let preserveTabScrollOnce = false;
  let sectionHost = null;
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const root = h("section", { class: "page page-unit" });

  activeSubbarOwner = ownerToken;
  document.body.classList.add("unit-view-active");
  clear(subbar);
  delete subbar.dataset.unitId;
  root.append(h("div", {
    class: "unit-state",
    role: "status",
    text: "Đang tải bài học..."
  }));

  function clearOwnedSubbar() {
    if (activeSubbarOwner !== ownerToken) return;
    dragController?.destroy();
    dragController = null;
    clear(subbar);
    delete subbar.dataset.unitId;
    activeSubbarOwner = null;
  }

  function syncAIContext() {
    if (!loadedUnit || disposed) return;
    setLessonContext({
      screen: "unit",
      unit: loadedUnit,
      sectionIdx: activeIndex
    });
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

  function ensureTabVisibleIfClipped(index) {
    const button = tabButtons[index];
    if (!button || !tabStrip) return;
    const stripRect = tabStrip.getBoundingClientRect();
    const btnRect = button.getBoundingClientRect();
    const isClipped = btnRect.left < stripRect.left + 8 || btnRect.right > stripRect.right - 8;
    if (isClipped) {
      button.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: "smooth" });
    }
  }

  function updateSubbarState(index, { ensureVisible = false } = {}) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    activeIndex = index;
    getVisited(unitId).add(index);
    tabButtons.forEach((button, tabIndex) => {
      const active = tabIndex === index;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.setAttribute("tabindex", active ? "0" : "-1");
      const visited = getVisited(unitId).has(tabIndex);
      button.classList.toggle("is-visited", visited && !active);
      const indicator = button.querySelector(".unit-tab-visited");
      if (indicator) indicator.hidden = active || !visited;
    });
    if (activeCount) activeCount.textContent = `${index + 1}/${loadedUnit.sections.length}`;
    if (progressFill) {
      progressFill.style.width = `${((index + 1) / loadedUnit.sections.length) * 100}%`;
    }
    if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(index + 1));
    if (previousButton) previousButton.disabled = index === 0;
    if (nextButton) nextButton.disabled = index === loadedUnit.sections.length - 1;
    if (ensureVisible) {
      ensureTabVisibleIfClipped(index);
    }
    dragController?.updateEdgeFades();
    notifyToc();
    syncAIContext();
  }

  function selectSection(index, { fromTabClick = false } = {}) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    if (viewMode === "all") {
      scrollToSection(index, { ensureTabVisible: !fromTabClick });
      return;
    }
    if (index === activeIndex) return;
    if (fromTabClick) preserveTabScrollOnce = true;
    navigate(unitRoute(unitId, index));
  }

  function scrollToSection(index, { ensureTabVisible = true } = {}) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    const section = root.querySelector(`#unit-section-${index}`);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    updateSubbarState(index, { ensureVisible: ensureTabVisible });
  }

  function buildSubbar() {
    const sections = loadedUnit.sections;
    previousButton = h("button", {
      class: "unit-subbar-arrow",
      type: "button",
      "aria-label": "Mục trước",
      text: "‹",
      onClick: () => selectSection(activeIndex - 1, { fromTabClick: false })
    });
    nextButton = h("button", {
      class: "unit-subbar-arrow",
      type: "button",
      "aria-label": "Mục tiếp",
      text: "›",
      onClick: () => selectSection(activeIndex + 1, { fromTabClick: false })
    });
    tabStrip = h("div", {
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
        onClick: () => selectSection(index, { fromTabClick: true })
      },
      h("span", { class: "unit-tab-label", text: section.label || String(index + 1) }),
      h("span", {
        class: "unit-tab-visited",
        "aria-label": "Đã ghé qua",
        hidden: !getVisited(unitId).has(index)
      }));
      tabStrip.append(button);
      return button;
    });

    const stripWrap = h("div", { class: "unit-tab-strip-wrap" }, tabStrip);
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
      previousButton, stripWrap, activeCount, nextButton);

    tabStrip.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const currentIndex = tabButtons.indexOf(event.target);
      if (currentIndex < 0) return;
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const nextIndex = (currentIndex + direction + tabButtons.length) % tabButtons.length;
      event.preventDefault();
      event.stopPropagation();
      tabButtons[nextIndex].focus();
      selectSection(nextIndex, { fromTabClick: false });
    });

    const bar = h("div", { class: "unit-subbar-content" }, nav, progressTrack);
    dragController?.destroy();
    clear(subbar);
    subbar.dataset.unitId = unitId;
    subbar.append(bar);
    subbar.hidden = false;
    dragController = attachDragToScroll(tabStrip, stripWrap);
    updateSubbarState(activeIndex, { ensureVisible: activeIndex > 0 });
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

  function updateFocusButtonState() {
    if (!focusButton) return;
    const focused = isSidebarCollapsed();
    focusButton.setAttribute("aria-pressed", String(focused));
    focusButton.classList.toggle("is-active", focused);
    const label = focusButton.querySelector("span");
    if (label) label.textContent = focused ? "Hiện mục lục" : "Chế độ Tập trung";
  }

  function renderControlsBar() {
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
    focusButton = h("button", {
      class: "secondary-button focus-mode-button",
      type: "button",
      "aria-pressed": String(isSidebarCollapsed()),
      onClick: () => {
        setSidebarCollapsed(!isSidebarCollapsed());
        updateFocusButtonState();
      }
    },
    svgIcon("focus", { size: 16 }),
    h("span", { text: isSidebarCollapsed() ? "Hiện mục lục" : "Chế độ Tập trung" }));
    updateFocusButtonState();

    return h("div", { class: "unit-controls-bar" },
      h("div", {
        class: "view-mode-toggle",
        role: "group",
        "aria-label": "Chế độ xem bài học"
      }, singleButton, allButton),
      focusButton);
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
      onClick: () => selectSection(activeIndex - 1, { fromTabClick: false })
    });
    const next = nextSection
      ? h("button", {
        class: "primary-button section-navigation-button",
        type: "button",
        text: `Mục tiếp · ${nextSection.title} →`,
        onClick: () => selectSection(activeIndex + 1, { fromTabClick: false })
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
      updateSubbarState(Number(visible[0].target.dataset.sectionIndex), { ensureVisible: false });
    }, {
      rootMargin: "-120px 0px -65% 0px",
      threshold: 0
    });
    root.querySelectorAll(".lesson-section").forEach(section => observer.observe(section));
  }

  function renderSectionBody({ animate = false } = {}) {
    if (!loadedUnit || !sectionHost || disposed) return;
    observer?.disconnect();
    observer = null;
    clear(sectionHost);
    const sections = loadedUnit.sections;
    if (viewMode === "all") {
      sectionHost.className = "lesson-sections lesson-sections-all";
      sectionHost.append(...sections.map((section, index) => renderSection(loadedUnit, section, index)));
      startFullViewObserver();
    } else {
      sectionHost.className = "lesson-sections lesson-sections-single";
      sectionHost.append(
        renderSection(loadedUnit, sections[activeIndex], activeIndex, { animate }),
        renderSectionNavigation()
      );
    }
  }

  function renderContent() {
    if (!loadedUnit || disposed) return;
    observer?.disconnect();
    observer = null;
    clear(root);
    const sections = loadedUnit.sections;
    activeIndex = safeSectionIndex(activeIndex, sections.length);
    sectionHost = h("div", { class: "lesson-sections" });
    const draftNotice = renderDraftNotice();
    if (draftNotice) root.append(draftNotice);
    root.append(
      renderUnitHeader(loadedUnit),
      renderControlsBar(),
      sectionHost
    );
    renderSectionBody({ animate: false });
    notifyToc();
    syncAIContext();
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
        target.closest("input, textarea, select, button, [contenteditable='true'], #ai-panel")) return;
    if (document.querySelector("dialog[open]")) return;
    const nextIndex = activeIndex + (event.key === "ArrowRight" ? 1 : -1);
    if (nextIndex < 0 || nextIndex >= loadedUnit.sections.length) return;
    event.preventDefault();
    selectSection(nextIndex, { fromTabClick: false });
  }

  function updateSection(nextSectionIdx) {
    if (!loadedUnit || disposed) return;
    const safeIdx = safeSectionIndex(nextSectionIdx, loadedUnit.sections.length);
    const keepScroll = preserveTabScrollOnce;
    preserveTabScrollOnce = false;

    if (viewMode === "all") {
      scrollToSection(safeIdx, { ensureTabVisible: !keepScroll });
      return;
    }

    updateSubbarState(safeIdx, { ensureVisible: !keepScroll });
    renderSectionBody({ animate: true });
  }

  function renderNotFound() {
    clear(root);
    clearOwnedSubbar();
    root.append(h("div", { class: "unit-state unit-not-found" },
      h("h1", { text: "Không tìm thấy bài học" }),
      h("p", { text: "Bài học này không tồn tại hoặc không còn được chia sẻ." }),
      h("a", { class: "primary-button", href: "#/", text: "Về Thư viện" })));
  }

  function renderLoadError(error) {
    clear(root);
    clearOwnedSubbar();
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
  sidebarListener = () => updateFocusButtonState();
  document.addEventListener("keydown", keydownHandler);
  window.addEventListener("labbook:sidebar-change", sidebarListener);
  desktopQuery.addEventListener("change", handleBreakpointChange);
  void loadUnit();

  return {
    unitId,
    element: root,
    updateSection,
    cleanup() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      document.removeEventListener("keydown", keydownHandler);
      window.removeEventListener("labbook:sidebar-change", sidebarListener);
      desktopQuery.removeEventListener("change", handleBreakpointChange);
      clearOwnedSubbar();
      document.body.classList.remove("unit-view-active");
      onTocChange(null);
    }
  };
}
