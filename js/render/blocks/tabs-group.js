import { clear, h } from "../../ui/dom.js";
import { renderRichText } from "../rich-text.js";

export function renderTabsGroupBlock(block, context = {}) {
  const tabs = Array.isArray(block.tabs) ? block.tabs : [];
  let activeIndex = 0;
  const uid = `tg-${context.sectionIdx ?? 0}-${context.blockIndex ?? 0}-${Math.random().toString(36).slice(2, 6)}`;

  const tablist = h("div", {
    class: "tabs-group-strip",
    role: "tablist",
    "aria-label": block.title || "Các khía cạnh nội dung"
  });
  const panel = h("div", {
    class: "tabs-group-panel",
    role: "tabpanel"
  });

  const buttons = tabs.map((tab, index) => {
    const btn = h("button", {
      id: `${uid}-tab-${index}`,
      class: "tabs-group-tab",
      type: "button",
      role: "tab",
      "aria-controls": `${uid}-panel`,
      "aria-selected": String(index === activeIndex),
      tabindex: index === activeIndex ? "0" : "-1",
      text: tab.label || `Mục ${index + 1}`,
      onClick: () => selectTab(index)
    });
    tablist.append(btn);
    return btn;
  });

  tablist.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const idx = buttons.indexOf(event.target);
    if (idx < 0) return;
    event.preventDefault();
    const next = (idx + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
    selectTab(next, true);
  });

  function selectTab(index, ensureVisible = false) {
    if (index < 0 || index >= tabs.length) return;
    activeIndex = index;
    buttons.forEach((btn, idx) => {
      const active = idx === activeIndex;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
      btn.setAttribute("tabindex", active ? "0" : "-1");
    });
    if (ensureVisible) {
      buttons[activeIndex]?.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: "smooth" });
    }
    const activeTab = tabs[activeIndex];
    panel.id = `${uid}-panel`;
    panel.setAttribute("aria-labelledby", `${uid}-tab-${activeIndex}`);
    clear(panel);
    panel.append(renderRichText(activeTab.body || ""));
    if (activeTab.note) {
      panel.append(h("div", { class: "tabs-group-note" }, renderRichText(activeTab.note)));
    }
  }

  if (tabs.length) selectTab(0);

  return h("section", { class: "content-block tabs-group-block" },
    block.title ? h("h3", { class: "tabs-group-title", text: block.title }) : null,
    h("div", { class: "tabs-group-header" }, tablist),
    panel);
}
