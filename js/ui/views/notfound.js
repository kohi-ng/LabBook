import { h } from "../dom.js";

export function renderNotFound() {
  return h("section", { class: "page" },
    h("h1", { text: "Không tìm thấy trang" }),
    h("p", {}, h("a", { href: "#/", text: "Về trang chủ" }))
  );
}
