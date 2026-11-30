import { h } from "../dom.js";
import { signInWithGoogle } from "../../core/auth.js";

export function renderLogin(state) {
  const error = state.error ? h("div", { class: "alert", role: "alert", text: state.error }) : null;
  const card = h("div", { class: "login-card" },
    h("h1", { text: "LabBook" }),
    h("p", { text: "Thư viện học liệu cho lớp học." }),
    h("button", {
      class: "primary-button",
      type: "button",
      text: "Đăng nhập bằng Google",
      onClick: () => signInWithGoogle()
    }),
    error
  );
  return h("div", { class: "login-wrap" }, card);
}
