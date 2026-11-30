import { initAuth, subscribe } from "./core/auth.js";
import { startRouter, navigate } from "./core/router.js";
import { clear, h, toast } from "./ui/dom.js";
import { initShell, hideShell, closeShellRoute, updateShell } from "./ui/shell.js";
import { renderLogin } from "./ui/views/login.js";
import { renderLibrary } from "./ui/views/library.js";
import { renderUnit } from "./ui/views/unit.js";
import { renderAdmin } from "./ui/views/admin.js";
import { renderNotFound } from "./ui/views/notfound.js";

const view = document.getElementById("view");
let shellInitialized = false;
let routerStarted = false;
let currentState = null;

function renderLoading() {
  hideShell();
  clear(view);
  view.append(h("div", { class: "login-wrap" }, h("p", { text: "Đang tải..." })));
}

function renderNotConfigured() {
  hideShell();
  clear(view);
  view.append(h("div", { class: "banner", role: "alert",
    text: "Chưa cấu hình Firebase. Mở `js/config/firebase-config.js` và dán config của project LabBook (xem docs/SETUP.md)." }));
}

function renderRoute(route) {
  if (!currentState || currentState.status !== "signed_in") return;
  if (route.name === "admin" || route.name === "admin-import") {
    if (!currentState.isAdmin) {
      toast("Bạn không có quyền truy cập khu vực này.");
      navigate("#/");
      return;
    }
  }

  closeShellRoute();
  clear(view);
  if (route.name === "library") {
    view.append(renderLibrary(route, currentState));
  } else if (route.name === "unit") {
    view.append(renderUnit(route));
  } else if (route.name === "admin" || route.name === "admin-import") {
    view.append(renderAdmin(route));
  } else {
    view.append(renderNotFound());
  }
  view.focus();
}

function renderAuth(state) {
  currentState = state;
  if (state.status === "loading") {
    renderLoading();
  } else if (state.status === "not_configured") {
    renderNotConfigured();
  } else if (state.status === "signed_out" || state.status === "error") {
    hideShell();
    clear(view);
    view.append(renderLogin(state));
  } else if (state.status === "signed_in") {
    if (!shellInitialized) {
      initShell(state);
      shellInitialized = true;
    } else {
      updateShell(state);
    }
    if (!routerStarted) {
      startRouter(renderRoute);
      routerStarted = true;
    }
  }
}

subscribe(renderAuth);
await initAuth();
