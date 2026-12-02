import { canUseAI, signOutUser } from "../../core/auth.js";
import { get, set } from "../../core/storage.js";
import { getTheme, setTheme } from "../../core/theme.js";
import { copyTextToClipboard } from "../../render/clipboard.js";
import { h, toast } from "../dom.js";

export function renderSettings(state) {
  const darkActive = getTheme() === "dark";
  const viewMode = get("unit_view_mode", "single");

  const themeInput = h("input", {
    id: "st-theme-dark",
    type: "checkbox",
    checked: darkActive,
    onChange: event => {
      const next = event.target.checked ? "dark" : "light";
      setTheme(next);
      toast(next === "dark" ? "Đã chuyển sang giao diện tối." : "Đã chuyển sang giao diện sáng.");
    }
  });

  const modeSelect = h("select", {
    class: "inp",
    "aria-label": "Chế độ đọc mặc định trên PC",
    onChange: event => {
      set("unit_view_mode", event.target.value);
      toast("Đã lưu chế độ đọc mặc định.");
    }
  },
  h("option", { value: "single", selected: viewMode !== "all", text: "Từng mục (gọn theo kiểu SOP)" }),
  h("option", { value: "all", selected: viewMode === "all", text: "Toàn bài (cuộn liên tục trên PC)" }));

  const page = h("section", { class: "page settings-page", "aria-labelledby": "settings-title" },
    h("div", { class: "page-head" },
      h("h1", { id: "settings-title", text: "Cài đặt" })),

    // Nhóm 1: Giao diện & Hiển thị
    h("details", { class: "settings-group", open: true },
      h("summary", {},
        h("span", { text: "Giao diện & hiển thị" }),
        h("span", { class: "chev", "aria-hidden": "true" })),
      h("div", { class: "settings-group-body" },
        h("div", { class: "settings-row" },
          h("div", { class: "settings-row-info" },
            h("strong", { text: "Chế độ tối (Dark Mode)" }),
            h("p", { class: "muted small", text: "Mặc định dùng nền sáng sạch. Bật khi cần học trong môi trường thiếu sáng." })),
          h("label", { class: "wake-switch", for: "st-theme-dark" },
            themeInput,
            h("span", { class: "sw", "aria-hidden": "true" }))),
        h("label", { class: "lbl" },
          h("span", { text: "Chế độ đọc bài học mặc định trên máy tính" }),
          modeSelect))),

    // Nhóm 2: Tài khoản & Quyền AI
    h("details", { class: "settings-group", open: true },
      h("summary", {},
        h("span", { text: "Tài khoản & quyền AI" }),
        h("span", { class: "chev", "aria-hidden": "true" })),
      h("div", { class: "settings-group-body" },
        h("div", { class: "settings-account-card" },
          h("div", { class: "settings-account-meta" },
            h("strong", { text: state.user?.displayName || "Người dùng Google" }),
            h("p", { class: "muted small", text: state.user?.email || "" }),
            h("div", { class: "settings-badges" },
              h("span", { class: "role-badge", text: state.role || "student" }),
              h("span", {
                class: `status-badge ${(state.isAdmin || state.aiEnabled || canUseAI()) ? "status-badge-published" : "status-badge-draft"}`,
                text: (state.isAdmin || state.aiEnabled || canUseAI()) ? "Trợ lý AI: Đã mở" : "Trợ lý AI: Chưa cấp quyền"
              }))),
          h("div", { class: "uid-row" },
            h("code", { text: state.user?.uid || "" }),
            h("button", {
              class: "secondary-button",
              type: "button",
              text: "Sao chép UID",
              onClick: () => { void copyTextToClipboard(state.user?.uid || "", "Đã sao chép UID."); }
            })),
          h("div", { class: "settings-account-actions" },
            h("button", {
              class: "danger-button",
              type: "button",
              text: "Đăng xuất",
              onClick: () => signOutUser()
            }))))));

  if (state.isAdmin) {
    page.append(
      h("details", { class: "settings-group", open: true },
        h("summary", {},
          h("span", { text: "Quản trị LabBook" }),
          h("span", { class: "chev", "aria-hidden": "true" })),
        h("div", { class: "settings-group-body" },
          h("div", { class: "list" },
            h("a", { class: "row settings-nav-row", href: "#/admin" },
              h("div", { class: "grow" },
                h("div", { class: "row-title", text: "Danh sách bài giảng & bài tập" }),
                h("div", { class: "row-meta", text: "Quản lý bản nháp, bài đã xuất bản, tải JSON hoặc xóa." })),
              h("span", { class: "row-end", text: "Mở ›" })),
            h("a", { class: "row settings-nav-row", href: "#/admin/import" },
              h("div", { class: "grow" },
                h("div", { class: "row-title", text: "Nhập / Cấu hình JSON Studio" }),
                h("div", { class: "row-meta", text: "Nạp bài mẫu, kiểm định Schema v1 và xuất bản lên thư viện." })),
              h("span", { class: "row-end", text: "Mở ›" })),
            h("a", { class: "row settings-nav-row", href: "#/admin/ai" },
              h("div", { class: "grow" },
                h("div", { class: "row-title", text: "Phân quyền AI (Admin / Student)" }),
                h("div", { class: "row-meta", text: "Bật/tắt AI toàn cục, chọn model mặc định và cấp quyền AI cho từng student." })),
              h("span", { class: "row-end", text: "Mở ›" }))))));
  }

  return page;
}
