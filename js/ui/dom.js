export function h(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  if (attrs) {
    for (const [name, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (name === "text") {
        element.textContent = String(value);
      } else if (name.startsWith("on") && typeof value === "function") {
        element.addEventListener(name.slice(2).toLowerCase(), value);
      } else if (name === "class") {
        element.className = String(value);
      } else if (name === "style" && typeof value === "object") {
        Object.assign(element.style, value);
      } else {
        element.setAttribute(name, value === true ? "" : String(value));
      }
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

export function clear(element) {
  while (element.firstChild) element.removeChild(element.firstChild);
}

export function toast(message) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const item = h("div", { class: "toast", role: "status", text: message });
  clear(root);
  root.append(item);
  window.setTimeout(() => {
    if (item.isConnected) item.remove();
  }, 2600);
}
