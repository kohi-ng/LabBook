import { h } from "../../ui/dom.js";

function isSafeImageSource(source) {
  if (typeof source !== "string" || !source || /\s/.test(source)) return false;
  if (/^(javascript|data|vbscript):/i.test(source.trim())) return false;
  if (source.startsWith("/") || source.startsWith("\\") || source.includes("..")) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(source)) {
    try {
      const url = new URL(source);
      return url.protocol === "https:" && Boolean(url.hostname);
    } catch {
      return false;
    }
  }
  return true;
}

export function renderImageBlock(block) {
  if (!isSafeImageSource(block.src)) {
    return h("aside", {
      class: "content-block image-invalid",
      role: "alert",
      text: "Liên kết ảnh không hợp lệ; chỉ hỗ trợ HTTPS hoặc đường dẫn tương đối an toàn."
    });
  }

  const image = h("img", {
    class: "lesson-image",
    src: block.src,
    alt: block.alt || "",
    loading: "lazy"
  });
  const dialogImage = h("img", {
    class: "lightbox-image",
    src: block.src,
    alt: block.alt || ""
  });
  const closeButton = h("button", {
    class: "secondary-button lightbox-close",
    type: "button",
    text: "Đóng",
    onClick: () => dialog.close()
  });
  const dialog = h("dialog", {
    class: "image-lightbox",
    "aria-modal": "true",
    "aria-label": block.alt || "Ảnh phóng to"
  }, closeButton, dialogImage);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  image.addEventListener("error", () => {
    image.alt = block.alt ? `${block.alt} (không tải được)` : "Không tải được ảnh";
    image.classList.add("image-load-error");
  });
  const trigger = h("button", {
    class: "image-lightbox-trigger",
    type: "button",
    "aria-label": `Phóng to ảnh${block.alt ? `: ${block.alt}` : ""}`,
    onClick: () => dialog.showModal()
  }, image);
  const children = [trigger, dialog];
  if (block.caption) children.push(h("figcaption", { class: "image-caption", text: block.caption }));
  return h("figure", { class: "content-block image-block" }, ...children);
}
