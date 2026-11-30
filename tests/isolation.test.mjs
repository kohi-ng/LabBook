import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const excludedDirs = new Set([".git", "node_modules", "dist", "docs", ".github"]);
const excludedFiles = new Set(["README.md", "tests/isolation.test.mjs"]);
const textExtensions = new Set(["", ".html", ".css", ".js", ".mjs", ".json", ".md", ".yml", ".yaml", ".gs", ".txt"]);
let failed = false;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!excludedDirs.has(entry.name)) walk(path.join(dir, entry.name));
      continue;
    }
    const full = path.join(dir, entry.name);
    const relative = path.relative(ROOT, full).replace(/\\/g, "/");
    if (excludedFiles.has(relative)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!textExtensions.has(ext)) continue;
    let text;
    try { text = fs.readFileSync(full, "utf8"); } catch { continue; }
    const checks = [];
    if (/labmana/i.test(text) || /labmana-ecd8e/i.test(text)) checks.push("chuỗi LabMana");
    if (relative !== "js/core/storage.js" && /\b(localStorage|sessionStorage)\b/.test(text)) checks.push("truy cập storage trực tiếp");
    if (/(?:href|src)=["']\//.test(text)) checks.push("đường dẫn tuyệt đối");
    if (checks.length) {
      text.split(/\r?\n/).forEach((line, i) => {
        if (/labmana/i.test(line) || /labmana-ecd8e/i.test(line) ||
            (relative !== "js/core/storage.js" && /\b(localStorage|sessionStorage)\b/.test(line)) ||
            /(?:href|src)=["']\//.test(line)) {
          console.error(`${relative}:${i + 1}: ${checks.join(", ")}`);
          failed = true;
        }
      });
    }
  }
}

walk(ROOT);
if (failed) process.exit(1);
console.log("Isolation OK");
