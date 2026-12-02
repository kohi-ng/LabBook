import { initAuth, subscribe } from "./core/auth.js";
import { startRouter, navigate } from "./core/router.js";
import { initTheme } from "./core/theme.js";
import { clear, h, toast } from "./ui/dom.js";
import { initShell, hideShell, closeShellRoute, updateShell, updateTopbarRoute } from "./ui/shell.js";
import { invalidateCatalogCache, listCatalog } from "./data/catalog.js";
import { updateSearchCatalog } from "./ui/search-modal.js";
import { setTocMode } from "./ui/toc.js";
import { clearLessonContext } from "./ai/context.js";
import { renderLogin } from "./ui/views/login.js";
import { renderLibrary } from "./ui/views/library.js";
import { renderUnit } from "./ui/views/unit.js";
import { renderSettings } from "./ui/views/settings.js";
import { renderAdmin } from "./ui/views/admin.js";
import { renderNotFound } from "./ui/views/notfound.js";

initTheme();

// Gỡ các Service Worker cũ (nếu có từ bản nền trước) để trình duyệt không bị kẹt cache cũ.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then(regs => regs.forEach(reg => { void reg.unregister(); }))
    .catch(() => {});
}

const view = document.getElementById("view");
let shellInitialized = false;
let routerStarted = false;
let currentState = null;
let currentRoute = null;
let catalogData = null;
let catalogLoading = false;
let catalogError = null;
let catalogRequest = null;
let activeUnitController = null;
let activeUnitToc = null;

function disposeCurrentView() {
  if (activeUnitController) {
    const controller = activeUnitController;
    activeUnitController = null;
    controller.cleanup();
  }
  activeUnitToc = null;
}

function renderToc() {
  if (!currentState || currentState.status !== "signed_in") return;
  if (currentRoute?.name === "unit" && activeUnitToc) {
    setTocMode("unit", activeUnitToc);
    return;
  }
  setTocMode("catalog", {
    catalog: catalogData || [],
    activeSubjectId: currentRoute?.name === "library" ? currentRoute.params.subjectId : null,
    activeRoute: currentRoute?.name || "library",
    isAdmin: currentState.isAdmin,
    loading: catalogLoading,
    error: catalogError,
    onRetry: () => { void loadCatalog(true); }
  });
}

function loadCatalog(forceRefresh = false) {
  if (catalogRequest) return catalogRequest;
  if (!forceRefresh && catalogData !== null) return Promise.resolve(catalogData);

  catalogLoading = true;
  catalogError = null;
  const request = listCatalog({ forceRefresh })
    .then(catalog => {
      catalogData = catalog;
      updateSearchCatalog(catalog);
      return catalog;
    })
    .catch(error => {
      catalogData = null;
      catalogError = error;
      return null;
    })
    .finally(() => {
      catalogLoading = false;
      catalogRequest = null;
      renderToc();
      if (currentRoute?.name === "library" && currentState?.status === "signed_in") {
        renderRoute(currentRoute);
      }
    });
  catalogRequest = request;
  renderToc();

  if (forceRefresh && currentRoute?.name === "library") renderRoute(currentRoute);
  return request;
}

async function refreshCatalog() {
  invalidateCatalogCache();
  catalogLoading = true;
  catalogError = null;
  renderToc();
  try {
    catalogData = await listCatalog({ forceRefresh: true });
    updateSearchCatalog(catalogData);
    return catalogData;
  } catch (error) {
    catalogData = null;
    catalogError = error;
    throw error;
  } finally {
    catalogLoading = false;
    renderToc();
    if (currentRoute?.name === "library" && currentState?.status === "signed_in") {
      renderRoute(currentRoute);
    }
  }
}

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

  // Chuyển mục con trong cùng một bài học: giữ nguyên dải tab & vị trí scrollLeft.
  if (route.name === "unit" && activeUnitController && activeUnitController.unitId === route.params.unitId) {
    currentRoute = route;
    closeShellRoute();
    updateTopbarRoute(route);
    activeUnitController.updateSection(route.params.sectionIdx);
    return;
  }

  disposeCurrentView();
  currentRoute = route;
  if (route.hash?.startsWith("#/admin") && !currentState.isAdmin) {
    toast("Bạn không có quyền truy cập khu vực này.");
    navigate("#/");
    return;
  }

  closeShellRoute();
  updateTopbarRoute(route);
  renderToc();
  clear(view);
  if (route.name === "library") {
    clearLessonContext("library");
    view.append(renderLibrary(route, currentState, {
      catalog: catalogData || [],
      loading: catalogLoading || (catalogData === null && !catalogError),
      error: catalogError,
      onRetry: () => { void loadCatalog(true); }
    }));
  } else if (route.name === "unit") {
    const unitView = renderUnit(route, {
      isAdmin: currentState.isAdmin,
      onTocChange: tocState => {
        activeUnitToc = tocState;
        if (currentRoute?.name === "unit") renderToc();
      }
    });
    activeUnitController = unitView;
    view.append(unitView.element);
  } else if (route.name === "settings") {
    clearLessonContext("settings");
    view.append(renderSettings(currentState));
  } else if (route.name === "admin" || route.name === "admin-import" || route.name === "admin-ai") {
    clearLessonContext("admin");
    view.append(renderAdmin(route, currentState, { refreshCatalog }));
  } else {
    clearLessonContext("notfound");
    view.append(renderNotFound());
  }
  view.focus();
  if (!catalogLoading && catalogData === null && !catalogError) void loadCatalog();
}

function renderAuth(state) {
  currentState = state;
  if (state.status === "loading") {
    disposeCurrentView();
    clearLessonContext("loading");
    renderLoading();
  } else if (state.status === "not_configured") {
    disposeCurrentView();
    clearLessonContext("not_configured");
    renderNotConfigured();
  } else if (state.status === "signed_out" || state.status === "error") {
    disposeCurrentView();
    clearLessonContext("signed_out");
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
