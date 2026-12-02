import { clear, h, svgIcon } from "./dom.js";

function publishedCount(subject) {
  return (subject.chapters || []).reduce((total, chapter) =>
    total + (chapter.units || []).length, 0);
}

function menuHead(title, subtitle) {
  return h("div", { class: "pm-head" },
    h("div", { class: "pm-head-info" },
      h("strong", { text: title }),
      subtitle ? h("span", { class: "pm-sub", text: subtitle }) : null),
    h("button", {
      class: "pm-close-btn",
      type: "button",
      "data-close-menu": "true",
      "aria-label": "Đóng mục lục"
    }, svgIcon("close", { size: 18 })));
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
  const wrap = h("nav", { class: "pm-body", "aria-label": "Mục lục thư viện" },
    menuHead("Thư viện LabBook", "Chọn môn học hoặc khu vực quản trị"));

  const list = h("div", { class: "pm-section" });
  list.append(h("a", {
    class: `pm-link${activeRoute === "library" && !activeSubjectId ? " active" : ""}`,
    href: "#/"
  }, h("span", { text: "Tất cả môn học" })));

  if (loading) {
    list.append(h("p", { class: "pm-empty", role: "status", text: "Đang tải mục lục..." }));
  } else if (error) {
    list.append(h("p", { class: "pm-empty", role: "alert", text: "Không tải được mục lục." }));
    list.append(h("button", {
      class: "secondary-button",
      type: "button",
      text: "Thử lại",
      onClick: onRetry
    }));
  } else {
    for (const subject of catalog) {
      list.append(h("a", {
        class: `pm-link${activeRoute === "library" && activeSubjectId === subject.id ? " active" : ""}`,
        href: `#/s/${encodeURIComponent(subject.id)}`
      },
      h("span", { text: subject.title }),
      h("span", { class: "pm-count", text: `${publishedCount(subject)} bài` })));
    }
  }
  wrap.append(list);

  const tools = h("div", { class: "pm-section" },
    h("p", { class: "pm-group-label", text: isAdmin ? "Cài đặt & Quản trị" : "Tiện ích" }),
    h("a", {
      class: `pm-link${activeRoute === "settings" ? " active" : ""}`,
      href: "#/settings"
    }, h("span", { text: "Cài đặt & Giao diện (Sáng / Tối)" })));

  if (isAdmin) {
    tools.append(
      h("a", {
        class: `pm-link${activeRoute === "admin" ? " active" : ""}`,
        href: "#/admin"
      }, h("span", { text: "Quản trị danh sách bài" })),
      h("a", {
        class: `pm-link${activeRoute === "admin-import" ? " active" : ""}`,
        href: "#/admin/import"
      }, h("span", { text: "Nhập / Cấu hình JSON" })),
      h("a", {
        class: `pm-link${activeRoute === "admin-ai" ? " active" : ""}`,
        href: "#/admin/ai"
      }, h("span", { text: "Phân quyền AI (Admin / Student)" })));
  }
  wrap.append(tools);
  return wrap;
}

export function renderUnitToc({
  unit,
  activeSectionIdx = 0,
  visited = null,
  viewMode = "single",
  onSectionSelect = () => {}
} = {}) {
  const sections = unit?.sections || [];
  const wrap = h("nav", { class: "pm-body", "aria-label": "Mục lục bài học" },
    menuHead(unit?.title || "Bài học", `${unit?.code ? `${unit.code} · ` : ""}${sections.length} mục`));

  const backHref = unit?.subject?.id ? `#/s/${encodeURIComponent(unit.subject.id)}` : "#/";
  wrap.append(h("div", { class: "pm-quick-bar" },
    h("a", { class: "pm-back-link", href: backHref, text: "← Danh sách bài" }),
    h("a", { class: "pm-back-link", href: "#/", text: "Tất cả môn" })));

  const list = h("div", { class: "pm-steps" });
  sections.forEach((section, index) => {
    const active = index === activeSectionIdx;
    const done = !active && Boolean(visited?.has(index));
    const link = h("a", {
      class: `pm-step${active ? " active" : ""}${done ? " done" : ""}`,
      href: viewMode === "all" ? `#unit-section-${index}` : `#/u/${encodeURIComponent(unit.id)}/${index}`,
      "aria-current": active ? "location" : undefined,
      onClick: viewMode === "all"
        ? event => {
          event.preventDefault();
          onSectionSelect(index);
        }
        : undefined
    },
    h("b", { text: section.label || String(index + 1) }),
    h("span", { text: section.title || `Mục ${index + 1}` }));
    list.append(link);
  });

  if (!sections.length) {
    wrap.append(h("p", { class: "pm-empty", text: "Bài học chưa có mục con." }));
  } else {
    wrap.append(h("div", { class: "pm-section" }, list));
  }
  return wrap;
}

export function setTocMode(mode, options = {}) {
  const toc = document.getElementById("toc");
  if (!toc) return;
  clear(toc);
  toc.append(mode === "unit" ? renderUnitToc(options) : renderCatalogToc(options));
}
