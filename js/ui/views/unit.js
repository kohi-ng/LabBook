import { getUnit } from "../../data/units.js";
import { get, set } from "../../core/storage.js";
import { canUseAI } from "../../core/auth.js";
import { navigate } from "../../core/router.js";
import { setLessonContext } from "../../ai/context.js";
import { openAIWithPrompt } from "../../ai/ui.js";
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

function attachDragToScroll(strip) {
  let pointerDown = false;
  let dragged = false;
  let startX = 0;
  let startScrollLeft = 0;
  let suppressNextClick = false;
  const DRAG_THRESHOLD = 6;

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

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);

  return {
    destroy() {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    }
  };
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

export function renderUnit(route, {
  isAdmin = false,
  onTocChange = () => {},
  unitReader = getUnit
} = {}) {
  const unitId = route.params.unitId;
  let disposed = false;
  let loadedUnit = null;
  let activeIndex = 0;
  let viewMode = "single";
  let expOpen = true;
  let sectionOpen = true;
  let observer = null;
  let keydownHandler = null;
  let dragController = null;
  let preserveTabScrollOnce = false;

  // Các node cố định (không xóa-vẽ lại khi chuyển mục cùng unitId để giữ nguyên scrollLeft!)
  let tabStrip = null;
  let tabButtons = [];
  let expDetailsWrap = null;
  let expToggleBtn = null;
  let sectionHeadHost = null;
  let sectionBodyHost = null;
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const root = h("section", { class: "page page-unit sop-view" });

  root.append(h("div", {
    class: "unit-state",
    role: "status",
    text: "Đang tải bài học..."
  }));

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
      visited: getVisited(unitId),
      viewMode,
      onSectionSelect: index => scrollToSection(index)
    });
  }

  function ensureTabVisibleIfClipped(index) {
    const button = tabButtons[index];
    if (!button || !tabStrip) return;
    const stripRect = tabStrip.getBoundingClientRect();
    const btnRect = button.getBoundingClientRect();
    if (btnRect.left < stripRect.left + 8 || btnRect.right > stripRect.right - 8) {
      button.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: "smooth" });
    }
  }

  function updateTabStates(index, { ensureVisible = false } = {}) {
    if (!loadedUnit || index < 0 || index >= loadedUnit.sections.length) return;
    activeIndex = index;
    const visited = getVisited(unitId);
    visited.add(index);
    tabButtons.forEach((btn, tabIdx) => {
      const active = tabIdx === index;
      const done = !active && visited.has(tabIdx);
      btn.classList.toggle("active", active);
      btn.classList.toggle("done", done);
      btn.setAttribute("aria-selected", String(active));
      btn.setAttribute("tabindex", active ? "0" : "-1");
    });
    if (ensureVisible) ensureTabVisibleIfClipped(index);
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
    updateTabStates(index, { ensureVisible: ensureTabVisible });
    renderSectionRunHead();
  }

  function renderSectionRunHead() {
    if (!loadedUnit || !sectionHeadHost) return;
    clear(sectionHeadHost);
    const sections = loadedUnit.sections;
    const activeSection = sections[activeIndex] || sections[0];
    const visited = getVisited(unitId);
    const pct = sections.length ? Math.round(((activeIndex + 1) / sections.length) * 100) : 0;

    const headingBtn = h("button", {
      class: "acc-btn",
      type: "button",
      "aria-expanded": String(sectionOpen),
      onClick: () => {
        sectionOpen = !sectionOpen;
        renderSectionRunHead();
      }
    },
    h("span", { text: activeSection.title || `Mục ${activeIndex + 1}` }),
    h("span", { class: `chev${sectionOpen ? " open" : ""}`, "aria-hidden": "true" }));

    const metaRow = h("div", { class: "section-meta-row" },
      h("p", {
        class: "muted small",
        text: `Mục ${activeIndex + 1}/${sections.length} · Đã xem ${visited.size}/${sections.length}`
      }),
      desktopQuery.matches
        ? h("div", { class: "sop-view-mode-inline", role: "group", "aria-label": "Chế độ xem" },
          h("button", {
            class: `link-btn${viewMode === "single" ? " is-current" : " muted"}`,
            type: "button",
            text: "Từng mục",
            onClick: () => setViewMode("single")
          }),
          h("span", { class: "muted", "aria-hidden": "true", text: "·" }),
          h("button", {
            class: `link-btn${viewMode === "all" ? " is-current" : " muted"}`,
            type: "button",
            text: "Toàn bài",
            onClick: () => setViewMode("all")
          }))
        : null);

    const bar = h("div", {
      class: "bar",
      role: "progressbar",
      "aria-label": "Tiến độ xem bài",
      "aria-valuemin": "0",
      "aria-valuemax": String(sections.length),
      "aria-valuenow": String(activeIndex + 1)
    }, h("span", { style: { width: `${pct}%` } }));

    sectionHeadHost.append(
      h("h2", {}, headingBtn),
      metaRow,
      bar
    );

    if (sectionOpen && sections.length > 1) {
      const strip = h("nav", { class: "toc-strip", "aria-label": "Chọn nhanh mục" },
        ...sections.map((sec, idx) => {
          const isCur = idx === activeIndex;
          const isDone = !isCur && visited.has(idx);
          return h("button", {
            class: `toc-pip${isCur ? " active" : ""}${isDone ? " done" : ""}`,
            type: "button",
            "aria-pressed": String(isCur),
            title: sec.title || `Mục ${idx + 1}`,
            text: String(idx + 1),
            onClick: () => selectSection(idx, { fromTabClick: false })
          });
        }));
      sectionHeadHost.append(strip);
    }
  }

  function renderStepNav() {
    const sections = loadedUnit.sections;
    const prevIdx = activeIndex - 1;
    const nextIdx = activeIndex + 1;
    const aiBtn = canUseAI()
      ? h("button", {
        class: "btn sm",
        type: "button",
        text: "Hỏi AI về mục này",
        onClick: () => {
          openAIWithPrompt({
            prompt: `Hãy tóm tắt ngắn gọn và giải thích trọng tâm của mục "${sections[activeIndex]?.title || ""}" trong bài học này.`,
            autoSend: true
          });
        }
      })
      : null;

    const nextControl = nextIdx < sections.length
      ? h("button", {
        class: "btn sm primary",
        type: "button",
        text: "Mục kế ›",
        onClick: () => selectSection(nextIdx, { fromTabClick: false })
      })
      : h("a", {
        class: "btn sm primary",
        href: loadedUnit.subject?.id ? `#/s/${encodeURIComponent(loadedUnit.subject.id)}` : "#/",
        text: "Hoàn tất ›"
      });

    return h("div", { class: "btn-row sop-step-nav" },
      h("button", {
        class: "btn sm",
        type: "button",
        disabled: prevIdx < 0,
        text: "‹ Mục trước",
        onClick: () => selectSection(prevIdx, { fromTabClick: false })
      }),
      aiBtn,
      nextControl);
  }

  function renderSingleSection(section, index, { animate = false } = {}) {
    return h("article", {
      class: `sopstep lesson-section${animate ? " is-entering" : ""}`,
      id: `unit-section-${index}`,
      "data-section-index": String(index)
    },
    h("div", { class: "step-meta" },
      h("span", { class: "step-label", text: section.label || `Mục ${index + 1}` }),
      h("span", { class: "step-role", text: `${section.blocks?.length || 0} nội dung` })),
    renderBlockList(loadedUnit, section, index),
    viewMode === "single" ? renderStepNav() : null);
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
      const idx = Number(visible[0].target.dataset.sectionIndex);
      if (idx !== activeIndex) {
        updateTabStates(idx, { ensureVisible: false });
        renderSectionRunHead();
      }
    }, {
      rootMargin: "-90px 0px -65% 0px",
      threshold: 0
    });
    sectionBodyHost?.querySelectorAll(".lesson-section").forEach(sec => observer.observe(sec));
  }

  function renderSectionBody({ animate = false } = {}) {
    if (!loadedUnit || !sectionBodyHost || disposed) return;
    observer?.disconnect();
    observer = null;
    clear(sectionBodyHost);
    const sections = loadedUnit.sections;
    if (viewMode === "all") {
      sectionBodyHost.append(
        ...sections.map((section, idx) => h("div", { class: "sop-all-item" },
          h("h3", { class: "sop-all-heading", text: `${section.label || idx + 1}. ${section.title}` }),
          renderSingleSection(section, idx)))
      );
      startFullViewObserver();
    } else {
      sectionBodyHost.append(renderSingleSection(sections[activeIndex], activeIndex, { animate }));
    }
  }

  function buildUnitShell() {
    if (!loadedUnit || disposed) return;
    clear(root);
    dragController?.destroy();
    dragController = null;

    const tone = modeTone(loadedUnit.mode);
    const backHref = loadedUnit.subject?.id ? `#/s/${encodeURIComponent(loadedUnit.subject.id)}` : "#/";

    // Thông báo bản nháp cho admin (nếu là draft)
    if (loadedUnit.status === "draft" && isAdmin) {
      root.append(h("aside", { class: "unit-draft-notice", role: "status" },
        h("span", { text: "Bản nháp — Chỉ quản trị viên nhìn thấy" }),
        h("a", {
          class: "link-btn",
          href: `#/admin/import/${encodeURIComponent(unitId)}`,
          text: "Sửa JSON"
        })));
    }

    // Dòng đầu kiểu SOP (.sop-head)
    root.append(h("div", { class: "sop-head" },
      h("a", { class: "link-btn", href: backHref, text: "← Danh sách bài" }),
      h("span", { class: "spacer" }),
      h("span", { class: "lab-code-tag", text: loadedUnit.code || "—" }),
      h("span", { class: `unit-mode unit-mode-${tone}`, text: modeLabel(loadedUnit.mode) })));

    // Tiêu đề bài dạng Accordion (.sop-title > .acc-btn)
    const expChev = h("span", { class: `chev${expOpen ? " open" : ""}`, "aria-hidden": "true" });
    expToggleBtn = h("button", {
      class: "acc-btn",
      type: "button",
      "aria-expanded": String(expOpen),
      onClick: () => {
        expOpen = !expOpen;
        expToggleBtn.setAttribute("aria-expanded", String(expOpen));
        expChev.classList.toggle("open", expOpen);
        if (expDetailsWrap) expDetailsWrap.hidden = !expOpen;
      }
    },
    h("span", { text: loadedUnit.title || "Bài học" }),
    expChev);

    root.append(h("h1", { class: "sop-title" }, expToggleBtn));

    // Dải tab ngang gạch chân (.tabs > .tab-btn) — GIỮ NGUYÊN DOM khi chuyển mục!
    tabStrip = h("nav", {
      class: "tabs",
      role: "tablist",
      "data-unit-id": unitId,
      "aria-label": "Chọn mục bài học"
    });
    tabButtons = loadedUnit.sections.map((section, index) => {
      const btn = h("button", {
        class: "tab-btn",
        type: "button",
        role: "tab",
        "aria-label": `${index + 1}: ${section.title}`,
        "aria-controls": `unit-section-${index}`,
        "aria-selected": "false",
        tabindex: index === activeIndex ? "0" : "-1",
        text: section.label || `Mục ${index + 1}`,
        onClick: () => selectSection(index, { fromTabClick: true })
      });
      tabStrip.append(btn);
      return btn;
    });

    tabStrip.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const idx = tabButtons.indexOf(event.target);
      if (idx < 0) return;
      event.preventDefault();
      event.stopPropagation();
      const next = (idx + (event.key === "ArrowRight" ? 1 : -1) + tabButtons.length) % tabButtons.length;
      tabButtons[next].focus();
      selectSection(next, { fromTabClick: false });
    });

    dragController = attachDragToScroll(tabStrip);

    expDetailsWrap = h("div", { class: "sop-exp-details", hidden: !expOpen },
      loadedUnit.summary ? h("p", { class: "sop-summary", text: loadedUnit.summary }) : null,
      tabStrip);

    sectionHeadHost = h("div", { class: "section-run-head" });
    sectionBodyHost = h("div", { class: "sop-body-host" });

    root.append(expDetailsWrap, sectionHeadHost, sectionBodyHost);
    updateTabStates(activeIndex, { ensureVisible: activeIndex > 0 });
    renderSectionRunHead();
    renderSectionBody({ animate: false });
  }

  function setViewMode(mode) {
    if (mode !== "single" && mode !== "all") return;
    if (mode === "all" && !desktopQuery.matches) return;
    if (viewMode === mode) return;
    viewMode = mode;
    set("unit_view_mode", viewMode);
    renderSectionRunHead();
    renderSectionBody({ animate: false });
    notifyToc();
  }

  function handleBreakpointChange() {
    if (!loadedUnit) return;
    const wantsFull = loadedUnit.mode === "ebook_outsource" || get("unit_view_mode", "single") === "all";
    const nextMode = desktopQuery.matches && wantsFull ? "all" : "single";
    if (nextMode !== viewMode) {
      viewMode = nextMode;
      renderSectionRunHead();
      renderSectionBody({ animate: false });
      notifyToc();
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

    // Giữ nguyên hoàn toàn DOM .tabs và scrollLeft khi bấm trực tiếp tab!
    updateTabStates(safeIdx, { ensureVisible: !keepScroll });
    renderSectionRunHead();
    renderSectionBody({ animate: true });
  }

  function renderNotFound() {
    clear(root);
    root.append(h("div", { class: "unit-state unit-not-found" },
      h("h1", { text: "Không tìm thấy bài học" }),
      h("p", { text: "Bài học này không tồn tại hoặc không còn được chia sẻ." }),
      h("a", { class: "primary-button", href: "#/", text: "Về danh sách bài" })));
  }

  function renderLoadError(error) {
    clear(root);
    root.append(h("div", { class: "unit-state unit-load-error", role: "alert" },
      h("h1", { text: "Không tải được bài học" }),
      h("p", { text: error.message || "Đã xảy ra lỗi khi tải bài học." }),
      h("button", {
        class: "secondary-button",
        type: "button",
        text: "Thử lại",
        onClick: () => { void loadUnit(true); }
      }),
      h("a", { class: "unit-state-link", href: "#/", text: "Về danh sách bài" })));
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
      buildUnitShell();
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
    unitId,
    element: root,
    updateSection,
    cleanup() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      dragController?.destroy();
      document.removeEventListener("keydown", keydownHandler);
      desktopQuery.removeEventListener("change", handleBreakpointChange);
      onTocChange(null);
    }
  };
}
