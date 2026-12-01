import { IMAGE_QUALITY, MAX_ATTACHMENTS, MAX_IMAGE_EDGE } from "./config.js";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Tệp không phải hình ảnh hợp lệ."));
    img.src = src;
  });
}

function chooseOutputMime(canvas) {
  try {
    const test = canvas.toDataURL("image/webp", IMAGE_QUALITY);
    if (test.startsWith("data:image/webp")) return "image/webp";
  } catch {
    // Fallback JPEG
  }
  return "image/jpeg";
}

export async function prepareImageAttachment(file) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    throw new Error("Chỉ hỗ trợ đính kèm tệp hình ảnh (PNG, JPG, WebP...).");
  }
  const sourceUrl = await readFileAsDataUrl(file);
  const image = await loadImage(sourceUrl);

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const maxDim = Math.max(width, height, 1);
  const scale = maxDim > MAX_IMAGE_EDGE ? MAX_IMAGE_EDGE / maxDim : 1;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ nén ảnh.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

  const mimeType = chooseOutputMime(canvas);
  const dataUrl = canvas.toDataURL(mimeType, IMAGE_QUALITY);
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) throw new Error("Không chuyển đổi được ảnh sang dữ liệu gửi AI.");
  const base64 = dataUrl.slice(commaIdx + 1);

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name || `anh-${Date.now()}.${mimeType === "image/webp" ? "webp" : "jpg"}`,
    mimeType,
    data: base64,
    previewUrl: dataUrl,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: Math.round((base64.length * 3) / 4)
  };
}

export function extractClipboardImages(clipboardEvent) {
  const items = clipboardEvent?.clipboardData?.items;
  if (!items) return [];
  const files = [];
  for (const item of items) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files;
}

export async function addAttachments(currentList, fileList) {
  const files = [...(fileList || [])].filter(Boolean);
  if (!files.length) return { added: [], errors: [] };

  const remaining = Math.max(0, MAX_ATTACHMENTS - currentList.length);
  const added = [];
  const errors = [];

  if (remaining === 0) {
    errors.push(`Chỉ được đính kèm tối đa ${MAX_ATTACHMENTS} ảnh mỗi lượt hỏi.`);
    return { added, errors };
  }

  const batch = files.slice(0, remaining);
  if (files.length > remaining) {
    errors.push(`Đã chọn ${files.length} ảnh; chỉ giữ ${remaining} ảnh đầu (tối đa ${MAX_ATTACHMENTS} ảnh).`);
  }

  for (const file of batch) {
    try {
      const prepared = await prepareImageAttachment(file);
      added.push(prepared);
    } catch (error) {
      errors.push(error.message || "Không xử lý được ảnh đính kèm.");
    }
  }

  return { added, errors };
}
