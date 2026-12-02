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

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_SHAPES = {
  sparkles: [
    ["path", { d: "M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z" }],
    ["path", { d: "M19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14z" }]
  ],
  lock: [
    ["rect", { x: "5", y: "11", width: "14", height: "10", rx: "2" }],
    ["path", { d: "M8 11V7a4 4 0 0 1 8 0v4" }]
  ],
  info: [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["path", { d: "M12 10v6" }],
    ["circle", { cx: "12", cy: "7.2", r: ".8", fill: "currentColor", stroke: "none" }]
  ],
  warn: [
    ["path", { d: "M12 3.5L21 19.5H3L12 3.5z" }],
    ["path", { d: "M12 9.5v4.5" }],
    ["circle", { cx: "12", cy: "16.8", r: ".8", fill: "currentColor", stroke: "none" }]
  ],
  note: [
    ["path", { d: "M6 4h9l4 4v12H6V4z" }],
    ["path", { d: "M15 4v4h4" }],
    ["path", { d: "M9 12h6M9 16h4" }]
  ],
  copy: [
    ["rect", { x: "9", y: "9", width: "11", height: "11", rx: "2" }],
    ["path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }]
  ],
  check: [
    ["path", { d: "M5 12.5l4.5 4.5L19 7.5" }]
  ],
  focus: [
    ["path", { d: "M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" }]
  ],
  paperclip: [
    ["path", { d: "M21 11.5l-8.5 8.5a5 5 0 0 1-7.1-7.1l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7l-8.8 8.8a1.7 1.7 0 0 1-2.4-2.4l8.1-8.1" }]
  ],
  send: [
    ["path", { d: "M21 3L10 14" }],
    ["path", { d: "M21 3l-6.5 18-3.8-7.2L3.5 10 21 3z" }]
  ],
  stop: [
    ["rect", { x: "6", y: "6", width: "12", height: "12", rx: "2", fill: "currentColor", stroke: "none" }]
  ],
  close: [
    ["path", { d: "M6 6l12 12M18 6L6 18" }]
  ],
  refresh: [
    ["path", { d: "M20 11a8 8 0 1 0 2 5.3" }],
    ["path", { d: "M20 4v7h-7" }]
  ],
  chevronRight: [
    ["path", { d: "M9 6l6 6-6 6" }]
  ],
  expand: [
    ["path", { d: "M15 3h6v6" }],
    ["path", { d: "M21 3l-7 7" }],
    ["path", { d: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" }]
  ],
  collapse: [
    ["path", { d: "M14 10l7-7" }],
    ["path", { d: "M14 4v6h6" }],
    ["path", { d: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" }]
  ]
};

export function svgIcon(name, { size = 18, className = "" } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", `ui-icon ${className}`.trim());
  for (const [tag, attrs] of ICON_SHAPES[name] || []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, value);
    }
    svg.append(node);
  }
  return svg;
}
