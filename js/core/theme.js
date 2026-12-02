import { get, set } from "./storage.js";

const THEME_KEY = "theme";

export function getTheme() {
  const saved = get(THEME_KEY, "light");
  return saved === "dark" ? "dark" : "light";
}

export function applyTheme(theme) {
  const normalized = theme === "dark" ? "dark" : "light";
  if (normalized === "dark") {
    document.documentElement.dataset.theme = "dark";
  } else {
    delete document.documentElement.dataset.theme;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", normalized === "dark" ? "#121417" : "#ffffff");
  }
  return normalized;
}

export function setTheme(theme) {
  const normalized = applyTheme(theme);
  set(THEME_KEY, normalized);
  return normalized;
}

export function initTheme() {
  return applyTheme(getTheme());
}
