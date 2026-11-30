import { h } from "../dom.js";

export function renderAdmin(route) {
  const title = route.name === "admin-import" ? "Nhập bài giảng bằng JSON" : "Quản trị";
  const items = route.name === "admin-import"
    ? [h("li", { text: "Trình nhập JSON sẽ được thêm ở Giai đoạn sau." })]
    : [
        h("li", { text: "Danh sách bài" }),
        h("li", {}, h("a", { href: "#/admin/import", text: "Nhập JSON" }))
      ];
  return h("section", { class: "page" },
    h("h1", { text: title }),
    h("ul", { class: "placeholder-list" }, ...items)
  );
}
