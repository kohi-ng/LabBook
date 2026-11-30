import { h } from "../dom.js";

export function renderLibrary(route, state) {
  const children = [
    h("h1", { text: "Thư viện" }),
    h("div", { class: "empty-state", text: "Thư viện đang trống" })
  ];
  if (route.params.subjectId) {
    children.push(h("p", { text: `Môn: ${route.params.subjectId}` }));
  }
  if (state.isAdmin) {
    children.push(h("p", {}, h("a", { href: "#/admin/import", text: "Nhập bài giảng bằng JSON" })));
  }
  return h("section", { class: "page" }, ...children);
}
