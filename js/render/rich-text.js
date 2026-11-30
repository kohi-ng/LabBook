import { h } from "../ui/dom.js";
import { copyTextToClipboard } from "./clipboard.js";

const INLINE_PATTERN = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\$([^$\n]+)\$|\[([^\]]+)\]\(([^)\s]+)\)/g;

function isSafeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function parseInline(text) {
  const source = String(text ?? "");
  const tokens = [];
  let cursor = 0;
  let match;
  const pattern = new RegExp(INLINE_PATTERN.source, "g");

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > cursor) tokens.push({ type: "text", text: source.slice(cursor, match.index) });
    if (match[1] !== undefined) {
      tokens.push({ type: "bold", children: parseInline(match[1]) });
    } else if (match[2] !== undefined) {
      tokens.push({ type: "italic", children: parseInline(match[2]) });
    } else if (match[3] !== undefined) {
      tokens.push({ type: "code", text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "math", text: match[4] });
    } else if (isSafeHttpsUrl(match[6])) {
      tokens.push({ type: "link", text: match[5], href: match[6] });
    } else {
      tokens.push({ type: "text", text: match[0] });
    }
    cursor = pattern.lastIndex;
  }
  if (cursor < source.length) tokens.push({ type: "text", text: source.slice(cursor) });
  return tokens;
}

function isUnorderedItem(line) {
  return /^\s*[-*]\s+/.test(line);
}

function isOrderedItem(line) {
  return /^\s*\d+\.\s+/.test(line);
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
}

function isTableDivider(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

function isTableStart(lines, index) {
  return index + 1 < lines.length && lines[index].includes("|") && isTableDivider(lines[index + 1]);
}

function isBlockStart(lines, index) {
  const line = lines[index];
  const trimmed = line.trim();
  return !trimmed ||
    /^```/.test(trimmed) ||
    /^##\s+/.test(trimmed) ||
    /^###\s+/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    trimmed.startsWith("$$") ||
    isUnorderedItem(line) ||
    isOrderedItem(line) ||
    isTableStart(lines, index);
}

export function parseMarkdown(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim();
      const codeLines = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: "codeBlock", language, code: codeLines.join("\n") });
      continue;
    }

    if (trimmed.startsWith("$$")) {
      let expression = trimmed.slice(2);
      if (expression.endsWith("$$")) {
        expression = expression.slice(0, -2);
        index += 1;
      } else {
        const mathLines = [expression];
        index += 1;
        while (index < lines.length && !lines[index].includes("$$")) {
          mathLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) {
          const endLine = lines[index];
          const closeIndex = endLine.indexOf("$$");
          mathLines.push(endLine.slice(0, closeIndex));
          index += 1;
        }
        expression = mathLines.join("\n").trim();
      }
      blocks.push({ type: "displayMath", text: expression });
      continue;
    }

    const heading = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
      const headers = splitTableRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (isUnorderedItem(line) || isOrderedItem(line)) {
      const ordered = isOrderedItem(line);
      const items = [];
      while (index < lines.length &&
          (ordered ? isOrderedItem(lines[index]) : isUnorderedItem(lines[index]))) {
        items.push(lines[index].replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, ""));
        index += 1;
      }
      blocks.push({ type: ordered ? "orderedList" : "unorderedList", items });
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ type: "quote", text: quoteLines.join(" ") });
      continue;
    }

    const paragraphLines = [trimmed];
    index += 1;
    while (index < lines.length && !isBlockStart(lines, index)) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", text: paragraphLines.join(" ") });
  }

  return blocks;
}

function renderMath(expression, displayMode) {
  const element = h(displayMode ? "div" : "span", {
    class: displayMode ? "rich-math rich-math-display" : "rich-math rich-math-inline"
  });
  if (window.katex && typeof window.katex.render === "function") {
    try {
      window.katex.render(expression, element, { throwOnError: false, displayMode });
      return element;
    } catch {
      element.classList.add("math-fallback");
    }
  } else {
    element.classList.add("math-fallback");
  }
  element.textContent = expression;
  return element;
}

function renderInlineTokens(tokens) {
  const fragment = document.createDocumentFragment();
  for (const token of tokens) {
    if (token.type === "text") {
      fragment.append(document.createTextNode(token.text));
    } else if (token.type === "bold") {
      fragment.append(h("strong", {}, renderInlineTokens(token.children)));
    } else if (token.type === "italic") {
      fragment.append(h("em", {}, renderInlineTokens(token.children)));
    } else if (token.type === "code") {
      fragment.append(h("code", { class: "rich-inline-code", text: token.text }));
    } else if (token.type === "math") {
      fragment.append(renderMath(token.text, false));
    } else if (token.type === "link") {
      fragment.append(h("a", {
        href: token.href,
        target: "_blank",
        rel: "noopener noreferrer"
      }, renderInlineTokens(parseInline(token.text))));
    }
  }
  return fragment;
}

export function renderRichInline(text) {
  return h("span", { class: "rich-inline" }, renderInlineTokens(parseInline(text)));
}

function renderCodeBlock(block) {
  const code = h("code", { text: block.code });
  const copyButton = h("button", {
    class: "secondary-button code-copy-button",
    type: "button",
    text: "Sao chép",
    onClick: () => { void copyTextToClipboard(block.code, "Đã sao chép mã."); }
  });
  return h("div", { class: "rich-code-block" },
    h("div", { class: "code-block-toolbar" },
      h("span", { text: block.language || "Khối mã" }),
      copyButton),
    h("pre", {}, code));
}

function renderTable(block) {
  const headerRow = h("tr", {}, ...block.headers.map(cell =>
    h("th", { scope: "col" }, renderInlineTokens(parseInline(cell)))));
  const bodyRows = block.rows.map(row =>
    h("tr", {}, ...block.headers.map((_, cellIndex) =>
      h("td", {}, renderInlineTokens(parseInline(row[cellIndex] || ""))))));
  const table = h("table", { class: "rich-table" },
    h("thead", {}, headerRow),
    h("tbody", {}, ...bodyRows));
  return h("div", { class: "rich-table-scroll", tabindex: "0", "aria-label": "Bảng nội dung có thể cuộn ngang" }, table);
}

function renderBlock(block) {
  if (block.type === "heading") {
    return h(block.level === 2 ? "h2" : "h3", {}, renderInlineTokens(parseInline(block.text)));
  }
  if (block.type === "paragraph") {
    return h("p", {}, renderInlineTokens(parseInline(block.text)));
  }
  if (block.type === "unorderedList" || block.type === "orderedList") {
    const tag = block.type === "orderedList" ? "ol" : "ul";
    return h(tag, {}, ...block.items.map(item =>
      h("li", {}, renderInlineTokens(parseInline(item)))));
  }
  if (block.type === "quote") {
    return h("blockquote", {}, h("p", {}, renderInlineTokens(parseInline(block.text))));
  }
  if (block.type === "codeBlock") return renderCodeBlock(block);
  if (block.type === "table") return renderTable(block);
  if (block.type === "displayMath") return renderMath(block.text, true);
  return document.createTextNode("");
}

export function renderRichText(source, { className = "" } = {}) {
  const root = h("div", {
    class: `rich-text ${className}`.trim()
  });
  for (const block of parseMarkdown(source)) root.append(renderBlock(block));
  return root;
}
