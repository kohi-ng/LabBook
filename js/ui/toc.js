import { clear, h } from "./dom.js";

function publishedCount(subject) {
  return (subject.chapters || []).reduce((total, chapter) =>
    total + (chapter.units || []).length, 0);
}

function tocLink(href, label, count, active, extraClass = "") {
  return h("a", {
    class: `toc-link ${extraClass}`.trim(),
    href,
    "aria-current": active ? "page" : undefined
  },
  h("span", { text: label }),
  count === null ? null : h("span", { class: "toc-count", text: String(count) }));
}

export function renderCatalogToc({
  catalog = [],
  activeSubjectId = null,
  activeRoute = "library",
  isAdmin = false,
  loading = false,
  error = null,
  onRetry = () => {}
} = {}) {
  const nav = h("nav", { class: "toc-nav", "aria-label": "Mục lục thư viện" });
  nav.append(tocLink("#/", "Tất cả môn học", null,
    activeRoute === "library" && !activeSubjectId));

  if (loading) {
    nav.append(h("p", { class: "toc-status", role: "status", text: "Đang tải mục lục..." }));
  } else if (error) {
    nav.append(h("p", { class: "toc-status", role: "alert", text: "Không tải được mục lục." }));
    nav.append(h("button", {
      class: "secondary-button toc-retry",
      type: "button",
      text: "Thử lại",
      onClick: onRetry
    }));
  } else {
    for (const subject of catalog) {
      nav.append(tocLink(
        `#/s/${encodeURIComponent(subject.id)}`,
        subject.title,
        publishedCount(subject),
        activeRoute === "library" && activeSubjectId === subject.id
      ));
    }
  }

  if (isAdmin) {
    nav.append(h("h2", { class: "toc-heading", text: "Quản trị" }));
    nav.append(h("a", {
      class: "toc-admin-link",
      href: "#/admin",
      "aria-current": activeRoute === "admin" ? "page" : undefined,
      text: "Quản trị"
    }));
    nav.append(h("a", {
      class: "toc-admin-link",
      href: "#/admin/import",
      "aria-current": activeRoute === "admin-import" ? "page" : undefined,
      text: "Nhập JSON"
    }));
    nav.append(h("a", {
      class: "toc-admin-link",
      href: "#/admin/ai",
      "aria-current": activeRoute === "admin-ai" ? "page" : undefined,
      text: "Phân quyền AI"
    }));
  }

  return nav;
}

export function renderUnitToc({
  unit,
  activeSectionIdx = 0,
  viewMode = "single",
  onSectionSelect = () => {}
} = {}) {
  const nav = h("nav", { class: "toc-nav", "aria-label": "Mục lục bài học" });
  nav.append(h("a", {
    class: "toc-link toc-back-link",
    href: unit?.subject?.id ? `#/s/${encodeURIComponent(unit.subject.id)}` : "#/",
    text: "← Về Thư viện"
  }));
  if (unit?.title) {
    nav.append(h("h2", { class: "toc-heading unit-toc-title", text: unit.title }));
  }

  for (const [index, section] of (unit?.sections || []).entries()) {
    nav.append(h("a", {
      class: "toc-link toc-section-link",
      href: viewMode === "all" ? `#unit-section-${index}` : `#/u/${encodeURIComponent(unit.id)}/${index}`,
      "aria-current": index === activeSectionIdx ? "location" : undefined,
      onClick: viewMode === "all"
        ? event => {
          event.preventDefault();
          onSectionSelect(index);
        }
        : undefined
    }, h("span", { text: section.label || section.title || String(index + 1) })));
  }

  if (!unit?.sections?.length) {
    nav.append(h("p", { class: "toc-status", text: "Bài học chưa có mục con." }));
  }
  return nav;
}

export function setTocMode(mode, options = {}) {
  const toc = document.getElementById("toc");
  if (!toc) return;
  clear(toc);
  toc.append(mode === "unit" ? renderUnitToc(options) : renderCatalogToc(options));
}
