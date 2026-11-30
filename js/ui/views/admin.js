import { h } from "../dom.js";
import { renderUnitList } from "../admin/unit-list.js";
import { renderImporter } from "../admin/importer.js";

export function renderAdmin(route, state, { refreshCatalog } = {}) {
  const editing = route.name === "admin-import" && route.params.unitId;
  const page = h("section", { class: "page admin-page", "aria-labelledby": "admin-title" },
    h("h1", { id: "admin-title", text: "Quản trị" }),
    h("nav", { class: "admin-tabs", "aria-label": "Khu vực quản trị" },
      h("a", {
        class: "admin-tab",
        href: "#/admin",
        "aria-current": route.name === "admin" ? "page" : undefined,
        text: "Danh sách bài"
      }),
      h("a", {
        class: "admin-tab",
        href: "#/admin/import",
        "aria-current": route.name === "admin-import" ? "page" : undefined,
        text: "Nhập / Cấu hình JSON"
      })));

  if (route.name === "admin-import") {
    page.append(renderImporter(route.params.unitId || null, state.user, { refreshCatalog }));
  } else {
    page.append(renderUnitList({ refreshCatalog }));
  }
  if (editing) page.classList.add("admin-page-editing");
  return page;
}
