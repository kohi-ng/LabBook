// ============ App shell: điều hướng tab + trạng thái kết nối + menu Tiến trình (logo) + Hỏi AI khi bôi đen ============
import { startStore, on, state } from "./store.js";
import { $, $$, esc, richHtml, snippet, renderMath } from "./utils.js";
import * as planner from "./tabs/planner.js";
import * as sop from "./tabs/sop.js";
import * as settings from "./tabs/settings.js";
import * as calc from "./tabs/calc.js";
import * as ai from "./tabs/ai.js";
import { isAiConfigured } from "./ai/config.js";
import { normalizeExperiment, secTagSp } from "./plan-logic.js";
import { restoreWake } from "./wake-lock.js";

const TABS = { planner, sop, calc, ai, settings };
const inited = {};
const progressToggle = $("#progress-menu-toggle");
const progressMenu = $("#progress-menu");
const progressBackdrop = $("#progress-backdrop");

let activeTab = "sop";
let bannerDismissedKey = "";
let pmQuery = "";
let pmFilter = "all"; // "all" | "todo" | "done"

function show(name) {
  if (!TABS[name]) name = "sop";
  activeTab = name;
  document.body.classList.toggle("ai-mode", name === "ai");
  closeProgressMenu();
  hideSelectionAsk();
  $$(".tab").forEach((s) => { s.hidden = s.id !== "tab-" + name; });
  $$("[data-tab]").forEach((b) => {
    const isAct = b.dataset.tab === name;
    b.classList.toggle("active", isAct);
    b.setAttribute("aria-current", isAct ? "page" : "false");
  });
  if (!inited[name]) { TABS[name].init($("#tab-" + name)); inited[name] = true; }
  TABS[name].onShow?.();
  updateConn();
  try { localStorage.setItem("labmana.tab", name); } catch { /* ignore */ }
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  window.scrollTo(0, 0);
}

/** API dùng chung cho Quy trình / Pha chế / Bôi đen mở tab AI kèm chip ngữ cảnh. */
window.labmanaOpenAiWithContext = function (payload = {}) {
  show("ai");
  ai.attachContextAndOpen?.(payload);
};

function updateConn() {
  const b = $("#banner");
  if (!b) return;
  let key = "";
  let html = "";
  let isErr = false;

  if (state.error === "NOT_CONFIGURED") {
    key = "firebase-not-configured";
    html = `<span>Chưa có <b>firebaseConfig</b>. Mở <code>js/firebase.js</code> và dán cấu hình Firebase (xem README.md).</span>`;
    isErr = true;
  } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
    key = "offline";
    html = `<span>Đang ngoại tuyến — dữ liệu vẫn được lưu cục bộ và tự đồng bộ khi có mạng.</span>`;
  } else if (activeTab === "ai" && !isAiConfigured()) {
    key = "ai-not-configured";
    html = `<span>Chưa cấu hình AI. Vào <b>Cài đặt → AI</b> hoặc xem <code>SETUP_AI.md</code>.</span>`;
  }

  if (!key || key === bannerDismissedKey) {
    b.classList.add("hidden");
    b.innerHTML = "";
    return;
  }
  b.classList.toggle("banner-err", isErr);
  b.innerHTML = `${html}<button type="button" class="banner-close" aria-label="Đóng thông báo">×</button>`;
  b.querySelector(".banner-close")?.addEventListener("click", () => {
    bannerDismissedKey = key;
    b.classList.add("hidden");
  });
  b.classList.remove("hidden");
}

$$("[data-tab]").forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
window.addEventListener("hashchange", () => show(location.hash.slice(1)));
window.addEventListener("online", () => { bannerDismissedKey = ""; updateConn(); });
window.addEventListener("offline", () => { bannerDismissedKey = ""; updateConn(); });
on("status", updateConn);

/* ---------------- Nút nổi "Hỏi AI" khi bôi đen văn bản ---------------- */
const selectionAskBtn = document.createElement("button");
selectionAskBtn.type = "button";
selectionAskBtn.className = "ai-selection-ask";
selectionAskBtn.textContent = "Hỏi AI";
selectionAskBtn.hidden = true;
selectionAskBtn.setAttribute("aria-label", "Hỏi AI về đoạn văn bản đang bôi đen");
document.body.appendChild(selectionAskBtn);

function hideSelectionAsk() {
  selectionAskBtn.hidden = true;
}

document.addEventListener("selectionchange", () => {
  if (activeTab !== "sop" && activeTab !== "planner") {
    hideSelectionAsk();
    return;
  }
  const sel = window.getSelection?.();
  const text = sel ? sel.toString().trim() : "";
  const container = $("#tab-" + activeTab);
  if (!text || text.length < 2 || !sel.rangeCount || !container?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    hideSelectionAsk();
    return;
  }
  selectionAskBtn.hidden = false;
});

selectionAskBtn.addEventListener("click", () => {
  const sel = window.getSelection?.();
  const text = sel ? sel.toString().trim() : "";
  hideSelectionAsk();
  if (!text) return;
  const label = activeTab === "sop" ? "Đoạn bôi đen · Quy trình" : "Đoạn bôi đen · Kế hoạch";
  window.labmanaOpenAiWithContext({
    contextIds: ["highlight"],
    highlight: { text, label }
  });
});

/* ---------------- Tiến trình — logo LABMANA, xổ dọc xuống ---------------- */
let progressRenderQueued = false;
function scheduleProgressMenuRender() {
  if (!progressMenu || progressMenu.hidden || progressRenderQueued) return;
  progressRenderQueued = true;
  requestAnimationFrame(() => {
    progressRenderQueued = false;
    renderProgressMenu();
  });
}
["status", "experiments", "runs", "run", "logs"].forEach((event) => on(event, scheduleProgressMenuRender));
window.addEventListener("labmana:progress-change", scheduleProgressMenuRender);

function normSearch(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

function openProgressMenu() {
  progressMenu.hidden = false;
  progressBackdrop.classList.add("open");
  progressToggle.setAttribute("aria-expanded", "true");
  renderProgressMenu();
}
function closeProgressMenu() {
  if (!progressToggle || !progressMenu || !progressBackdrop) return;
  progressMenu.hidden = true;
  progressBackdrop.classList.remove("open");
  progressToggle.setAttribute("aria-expanded", "false");
}

const plainTitle = (step) => (step.title ? richHtml(step.title) : esc(snippet(step.text, 60)));

function renderProgressMenu() {
  if (!progressMenu || progressMenu.hidden) return;
  const raw = state.experiments.find((item) => item.id === state.activeRun?.exp_id);
  if (!raw || !sop.isExperimentOpen()) {
    progressMenu.innerHTML = `<div class="pm-empty">Chưa mở bài nào. Vào tab <b>Quy trình</b> và chọn một bài để xem tiến trình.</div>`;
    return;
  }
  const scrollTop = progressMenu.scrollTop;
  const wasFocusedSearch = document.activeElement?.id === "pm-search";
  const exp = normalizeExperiment(raw);
  const { sectionId, stepId } = sop.getSelection();
  const total = exp.sections.reduce((sum, section) => sum + section.steps.length, 0);
  const done = exp.sections.reduce((sum, section) => sum + section.steps.filter((step) => sop.isStepProgressDone(step.id)).length, 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const q = normSearch(pmQuery.trim());

  const sectionsHtml = exp.sections.map((section, si) => {
    const sectionDone = section.steps.filter((step) => sop.isStepProgressDone(step.id)).length;
    const filteredSteps = section.steps
      .map((step, ti) => ({ step, ti, isDone: sop.isStepProgressDone(step.id) }))
      .filter(({ step, ti, isDone }) => {
        if (pmFilter === "done" && !isDone) return false;
        if (pmFilter === "todo" && isDone) return false;
        if (!q) return true;
        const hay = normSearch(`${si}.${ti + 1} ${section.section_name || ""} ${step.title || ""} ${step.text || ""}`);
        return hay.includes(q);
      });
    if (!filteredSteps.length && (q || pmFilter !== "all")) return "";
    return `<div class="pm-section">
      <button type="button" class="pm-section-title ${section.id === sectionId ? "active" : ""}" data-progress-section="${esc(section.id)}">
        <span>${secTagSp(si)} · ${richHtml(section.section_name) || "Chưa đặt tên"}</span><span>${sectionDone}/${section.steps.length}</span>
      </button>
      <div class="pm-steps">${filteredSteps.map(({ step, ti, isDone }) => {
        const cls = [isDone ? "done" : "", step.id === stepId ? "active" : ""].join(" ");
        return `<button type="button" class="pm-step ${cls}" data-progress-step="${esc(step.id)}" data-progress-section="${esc(section.id)}"><b>${si}.${ti + 1}</b><span>${plainTitle(step)}</span></button>`;
      }).join("")}</div>
    </div>`;
  }).filter(Boolean).join("");

  progressMenu.innerHTML = `<div class="pm-head">
      <div><strong>${esc(exp.title || "Bài thí nghiệm")}</strong><span class="muted small">${done}/${total} bước · ${pct}%</span></div>
      <div class="pm-actions"><button type="button" class="link-btn" data-progress-csv>Xuất CSV</button></div>
    </div>
    <div class="bar"><span style="width:${pct}%"></span></div>
    <div class="pm-controls">
      <label class="sr-only" for="pm-search">Tìm bước nhanh</label>
      <input id="pm-search" class="inp sm" type="search" placeholder="Tìm bước nhanh…" value="${esc(pmQuery)}" autocomplete="off">
      <div class="pm-filters" role="group" aria-label="Lọc trạng thái bước">
        <button type="button" class="chip ${pmFilter === "all" ? "on" : ""}" data-pm-filter="all" aria-pressed="${pmFilter === "all"}">Tất cả (${total})</button>
        <button type="button" class="chip ${pmFilter === "todo" ? "on" : ""}" data-pm-filter="todo" aria-pressed="${pmFilter === "todo"}">Chưa làm (${total - done})</button>
        <button type="button" class="chip ${pmFilter === "done" ? "on" : ""}" data-pm-filter="done" aria-pressed="${pmFilter === "done"}">Đã xong (${done})</button>
      </div>
    </div>
    ${sectionsHtml || `<div class="pm-empty">Không có bước nào khớp bộ lọc.</div>`}`;

  renderMath(progressMenu);
  progressMenu.scrollTop = scrollTop;
  if (wasFocusedSearch) {
    const inp = progressMenu.querySelector("#pm-search");
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
}

progressToggle.addEventListener("click", () => {
  progressMenu.hidden ? openProgressMenu() : closeProgressMenu();
});
progressBackdrop.addEventListener("click", closeProgressMenu);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeProgressMenu(); });
progressMenu.addEventListener("input", (event) => {
  if (event.target.id === "pm-search") {
    pmQuery = event.target.value;
    renderProgressMenu();
  }
});
progressMenu.addEventListener("click", (event) => {
  const filterBtn = event.target.closest("[data-pm-filter]");
  if (filterBtn) {
    pmFilter = filterBtn.dataset.pmFilter;
    renderProgressMenu();
    return;
  }
  const button = event.target.closest("[data-progress-csv],[data-progress-section],[data-progress-step]");
  if (!button) return;
  if (button.hasAttribute("data-progress-csv")) return sop.exportCurrentCsv();
  closeProgressMenu();
  if (location.hash !== "#sop") show("sop");
  sop.goToProgress(button.dataset.progressSection || null, button.dataset.progressStep || null);
});

let first = location.hash.slice(1);
if (!TABS[first]) { try { first = localStorage.getItem("labmana.tab"); } catch { first = null; } }
show(TABS[first] ? first : "sop");
updateConn();
startStore();
restoreWake();
window.__introAppReady?.();
window.__intro?.then(() => show("sop"));

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
