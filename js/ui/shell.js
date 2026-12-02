import { h, clear, toast } from "./dom.js";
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

export function closeMenu() {
  document.body.classList.remove("drawer-open");
  document.getElementById("toc")?.setAttribute("hidden", "");
  document.getElementById("backdrop")?.setAttribute("hidden", "");
  document.getElementById("menu-button")?.setAttribute("aria-expanded", "false");
}

function openMenu() {
  closePopover();
  document.body.classList.add("drawer-open");
  document.getElementById("toc")?.removeAttribute("hidden");
  document.getElementById("backdrop")?.removeAttribute("hidden");
  document.getElementById("menu-button")?.setAttribute("aria-expanded", "true");
}

function isMenuOpen() {
  const toc = document.getElementById("toc");
  return Boolean(toc && !toc.hidden);
}

export function closeShellRoute() {
  closePopover();
  closeMenu();
  document.getElementById("view")?.focus();
}

export function updateTopbarRoute(route) {
  const settingsBtn = document.getElementById("settings-button");
  if (!settingsBtn) return;
  const active = route?.name === "settings" ||
    route?.name === "admin" ||
    route?.name === "admin-import" ||
    route?.name === "admin-ai";
  settingsBtn.classList.toggle("active", active);
  if (active) settingsBtn.setAttribute("aria-current", "page");
  else settingsBtn.removeAttribute("aria-current");
}

function toggleAvatarPopover(event) {
  event.stopPropagation();
  if (!state) return;
  closeMenu();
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
  children.push(h("a", {
    class: "menu-link",
    href: "#/settings",
    text: "Cài đặt & Giao diện",
    onClick: closePopover
  }));
  if (state.isAdmin) {
    children.push(h("a", {
      class: "menu-link",
      href: "#/admin",
      text: "Quản trị bài học",
      onClick: closePopover
    }));
    children.push(h("a", {
      class: "menu-link",
      href: "#/admin/ai",
      text: "Phân quyền AI",
      onClick: closePopover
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
  const toc = document.getElementById("toc");
  const backdrop = document.getElementById("backdrop");
  topbar.hidden = false;
  toc.hidden = true;
  backdrop.hidden = true;

  const menu = document.getElementById("menu-button");
  menu.addEventListener("click", () => {
    if (isMenuOpen()) closeMenu();
    else openMenu();
  });

  document.getElementById("avatar-button")?.addEventListener("click", toggleAvatarPopover);
  backdrop.addEventListener("click", closeMenu);
  toc.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("a, [data-close-menu]")) {
      closeMenu();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closePopover();
      closeMenu();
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
  closeMenu();
  document.querySelector(".topbar").hidden = true;
  document.body.classList.remove("drawer-open", "ai-panel-open");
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
