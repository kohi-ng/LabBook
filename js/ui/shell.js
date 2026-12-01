import { h, clear, toast } from "./dom.js";
import { get, set } from "../core/storage.js";
import { signOutUser } from "../core/auth.js";
import { closeSearchModal, initSearchModal } from "./search-modal.js";
import { closeAIPanel, initAIAssistant, updateAIAssistantAuth } from "../ai/ui.js";

let state = null;
let popover = null;

function copyText(text) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Đã sao chép UID");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.append(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
      toast("Đã sao chép UID");
    }
  };
  copy();
}

function closePopover() {
  if (popover) {
    popover.remove();
    popover = null;
  }
  const button = document.getElementById("avatar-button");
  button?.setAttribute("aria-expanded", "false");
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  document.getElementById("backdrop")?.setAttribute("hidden", "");
  document.getElementById("menu-button")?.setAttribute("aria-expanded", "false");
}

function openDrawer() {
  document.body.classList.add("drawer-open");
  document.getElementById("backdrop")?.removeAttribute("hidden");
  document.getElementById("menu-button")?.setAttribute("aria-expanded", "true");
}

export function isSidebarCollapsed() {
  return document.body.classList.contains("sidebar-collapsed");
}

export function setSidebarCollapsed(collapsed) {
  const next = Boolean(collapsed);
  document.body.classList.toggle("sidebar-collapsed", next);
  set("shell_sidebar_collapsed", next);
  window.dispatchEvent(new CustomEvent("labbook:sidebar-change", { detail: { collapsed: next } }));
}

export function closeShellRoute() {
  closePopover();
  closeDrawer();
  document.getElementById("view")?.focus();
}

function toggleAvatarPopover(event) {
  event.stopPropagation();
  if (!state) return;
  const avatar = document.getElementById("avatar-button");
  if (popover) {
    closePopover();
    return;
  }
  const person = h("div", { class: "avatar-person" },
    h("strong", { text: state.user?.displayName || "Người dùng" }),
    h("span", { text: state.user?.email || "" }),
    h("span", { class: "role-badge", text: state.role || "student" })
  );
  const uid = h("div", { class: "uid-row" },
    h("code", { text: state.user?.uid || "" }),
    h("button", {
      class: "secondary-button",
      type: "button",
      text: "Sao chép",
      onClick: () => copyText(state.user?.uid || "")
    })
  );
  const children = [person, uid];
  if (state.isAdmin) {
    children.push(h("a", {
      class: "menu-link",
      href: "#/admin",
      text: "Quản trị"
    }));
  }
  children.push(h("button", {
    class: "menu-button",
    type: "button",
    text: "Đăng xuất",
    onClick: () => signOutUser()
  }));
  popover = h("div", {
    class: "avatar-popover",
    role: "menu",
    "aria-label": "Tài khoản"
  }, ...children);
  document.body.append(popover);
  avatar?.setAttribute("aria-expanded", "true");
  popover.querySelector("button, a")?.focus();
}

export function initShell(authState) {
  state = authState;
  const topbar = document.querySelector(".topbar");
  const subbar = document.getElementById("subbar");
  const toc = document.getElementById("toc");
  topbar.hidden = false;
  subbar.hidden = false;
  toc.hidden = false;

  const collapsed = get("shell_sidebar_collapsed", false);
  document.body.classList.toggle("sidebar-collapsed", Boolean(collapsed));

  const menu = document.getElementById("menu-button");
  menu.addEventListener("click", () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setSidebarCollapsed(!isSidebarCollapsed());
    } else if (document.body.classList.contains("drawer-open")) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });

  document.getElementById("avatar-button")?.addEventListener("click", toggleAvatarPopover);
  document.getElementById("backdrop").addEventListener("click", closeDrawer);
  toc.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("a")) closeDrawer();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closePopover();
      closeDrawer();
    }
  });
  document.addEventListener("click", event => {
    if (popover && !popover.contains(event.target) &&
        event.target !== document.getElementById("avatar-button")) {
      closePopover();
    }
  });

  initSearchModal({ button: document.getElementById("search-button") });
  initAIAssistant(authState);
  updateShell(authState);
}

export function hideShell() {
  closeSearchModal();
  closeAIPanel();
  updateAIAssistantAuth(null);
  document.querySelector(".topbar").hidden = true;
  document.getElementById("subbar").hidden = true;
  document.getElementById("toc").hidden = true;
  document.getElementById("backdrop").hidden = true;
  document.body.classList.remove("drawer-open", "sidebar-collapsed", "ai-panel-open");
  closePopover();
}

export function updateShell(authState) {
  state = authState;
  const avatar = document.getElementById("avatar-button");
  clear(avatar);
  const initial = (state.user?.displayName || state.user?.email || "L").charAt(0).toUpperCase();
  const photoURL = state.user?.photoURL;
  if (photoURL) {
    const img = h("img", {
      src: photoURL,
      alt: "",
      referrerpolicy: "no-referrer"
    });
    img.addEventListener("error", () => {
      clear(avatar);
      avatar.textContent = initial;
    });
    avatar.append(img);
  } else {
    avatar.textContent = initial;
  }
  updateAIAssistantAuth(authState);
}
