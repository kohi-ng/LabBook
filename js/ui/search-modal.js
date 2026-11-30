import { listCatalog } from "../data/catalog.js";
import { navigate } from "../core/router.js";
import { h, clear } from "./dom.js";

const MODE_LABELS = {
  lecture: "Bài giảng",
  practice: "Luyện tập",
  assignment: "Bài tập",
  sop: "Quy trình",
  cyberbook: "Bài giảng",
  test: "Luyện tập",
  highend_test: "Luyện tập",
  ebook_outsource: "Bài giảng"
};

let initialized = false;
let activeDialog = null;
let resetSearchData = () => {};
let catalogSnapshot = null;
let updateSearchInstance = () => {};

export function normalizeText(value) {
  return String(value ?? "")
    .replace(/[đĐ]/g, character => character === "Đ" ? "D" : "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function updateSearchCatalog(catalog) {
  catalogSnapshot = catalog;
  updateSearchInstance(catalog);
}

function flattenCatalog(catalog) {
  return catalog.flatMap(subject => (subject.chapters || []).flatMap(chapter =>
    (chapter.units || []).map(unit => ({ unit, subject, chapter }))));
}

export function initSearchModal({ button = document.getElementById("search-button") } = {}) {
  if (initialized || !button) return;
  initialized = true;

  let catalog = catalogSnapshot;
  let catalogPromise = catalog ? Promise.resolve(catalog) : null;
  let catalogGeneration = 0;
  let activeIndex = -1;
  let matches = [];
  const dialog = h("dialog", {
    id: "search-dialog",
    class: "search-dialog",
    "aria-labelledby": "search-dialog-title"
  });
  activeDialog = dialog;
  const input = h("input", {
    class: "search-input",
    type: "search",
    autocomplete: "off",
    placeholder: "Tìm bài học...",
    "aria-label": "Tìm theo tên, mã, thẻ hoặc môn học"
  });
  const results = h("ul", {
    class: "search-results",
    role: "listbox",
    "aria-label": "Kết quả tìm kiếm"
  });
  const status = h("p", { class: "search-status", role: "status" });
  const closeButton = h("button", {
    class: "secondary-button",
    type: "button",
    text: "Đóng",
    onClick: () => dialog.close()
  });

  function navigateToResult(index) {
    const result = matches[index];
    if (!result) return;
    dialog.close();
    navigate(`#/u/${encodeURIComponent(result.unit.id)}/0`);
  }

  function renderResults() {
    clear(results);
    activeIndex = -1;
    const query = normalizeText(input.value.trim());
    if (!catalog) {
      status.textContent = "Đang tải thư viện...";
      return;
    }
    if (!query) {
      matches = [];
      status.textContent = "Nhập từ khóa để tìm bài học.";
      return;
    }

    matches = flattenCatalog(catalog).filter(({ unit, subject, chapter }) => {
      const fields = [unit.title, unit.code, ...(unit.tags || []), subject.title, chapter.title];
      return fields.some(field => normalizeText(field).includes(query));
    }).slice(0, 15);

    if (!matches.length) {
      status.textContent = "Không tìm thấy bài học phù hợp.";
      return;
    }
    status.textContent = `${matches.length} kết quả`;
    matches.forEach(({ unit, subject, chapter }, index) => {
      results.append(h("li", {}, h("button", {
        class: "search-result",
        type: "button",
        role: "option",
        "aria-selected": "false",
        onClick: () => navigateToResult(index)
      },
      h("span", { class: "search-result-title", text: `${unit.code || ""} ${unit.title || ""}`.trim() }),
      h("span", { class: "search-result-path", text: `${subject.title} · ${chapter.title}` }),
      h("span", { class: "search-result-meta", text: MODE_LABELS[unit.mode] || "Bài học" }))));
    });
  }

  function loadSearchCatalog() {
    if (catalog) return Promise.resolve(catalog);
    if (!catalogPromise) {
      const requestGeneration = catalogGeneration;
      catalogPromise = listCatalog()
        .then(value => {
          if (requestGeneration === catalogGeneration) catalog = value;
          return value;
        })
        .catch(error => {
          catalogPromise = null;
          throw error;
        });
    }
    return catalogPromise;
  }

  function openDialog() {
    if (button.closest(".topbar")?.hidden || button.disabled) return;
    if (!dialog.open) dialog.showModal();
    input.value = "";
    renderResults();
    input.focus();
    const requestGeneration = catalogGeneration;
    loadSearchCatalog().then(renderResults).catch(error => {
      if (requestGeneration === catalogGeneration) {
        status.textContent = error.message || "Không thể tải thư viện để tìm kiếm.";
      }
    });
  }

  input.addEventListener("input", renderResults);
  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" && matches.length) {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % matches.length;
    } else if (event.key === "ArrowUp" && matches.length) {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + matches.length) % matches.length;
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      navigateToResult(activeIndex);
      return;
    } else {
      return;
    }
    [...results.querySelectorAll(".search-result")].forEach((item, index) => {
      item.setAttribute("aria-selected", String(index === activeIndex));
    });
    results.querySelectorAll(".search-result")[activeIndex]?.scrollIntoView({ block: "nearest" });
  });

  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    activeIndex = -1;
    if (button.isConnected && !button.closest(".topbar")?.hidden) button.focus();
  });

  dialog.append(
    h("div", { class: "search-dialog-header" },
      h("h2", { id: "search-dialog-title", text: "Tìm kiếm nhanh" }),
      closeButton),
    input,
    results,
    status
  );
  document.body.append(dialog);
  resetSearchData = () => {
    catalogGeneration += 1;
    catalog = null;
    catalogPromise = null;
    catalogSnapshot = null;
    matches = [];
    activeIndex = -1;
    clear(results);
    status.textContent = "";
  };
  updateSearchInstance = value => {
    catalog = value;
    catalogPromise = Promise.resolve(value);
    if (dialog.open) renderResults();
  };
  button.addEventListener("click", openDialog);

  document.addEventListener("keydown", event => {
    if (button.closest(".topbar")?.hidden || button.disabled) return;
    const target = event.target;
    const isEditable = target instanceof HTMLElement &&
      (target.matches("input, textarea, select") || target.isContentEditable);
    if (isEditable) return;
    const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
    if (shortcut || (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey)) {
      event.preventDefault();
      openDialog();
    }
  });
}

export function closeSearchModal() {
  if (activeDialog?.open) activeDialog.close();
  resetSearchData();
}
