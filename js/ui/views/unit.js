import { h } from "../dom.js";

export function renderUnit(route) {
  const section = route.params.sectionIdx === null ? "chưa chọn" : String(route.params.sectionIdx);
  return h("section", { class: "page page-unit" },
    h("h1", { text: `Bài học: ${route.params.unitId}` }),
    h("p", { text: `Mục con: ${section}` }),
    h("div", { class: "placeholder-card", text: "Trình chiếu sẽ có ở Bước 4." })
  );
}
