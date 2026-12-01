// Xử lý đính kèm đa phương thức: ảnh (nén JPEG <=1600px, q0.85, <=7MB base64), PDF, âm thanh, video.
// Tổng yêu cầu tối đa 20 MB; tệp chỉ sống trong phiên (không lưu localStorage).
export const MAX_REQUEST_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_BASE64_BYTES = 7 * 1024 * 1024;

const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_QUALITY = 0.85;

const EXT_MIME = Object.freeze({
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mpeg: "video/mpeg"
});

export function getMimeType(file) {
  const declared = String(file?.type || "").toLowerCase();
  if (/^(image\/|application\/pdf$|audio\/|video\/)/.test(declared)) return declared;
  const ext = String(file?.name || "").toLowerCase().split(".").pop();
  return EXT_MIME[ext] || "";
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("ai/image-encoding-failed"));
    }, "image/jpeg", IMAGE_QUALITY);
  });
}

async function loadImage(file) {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ai/image-decode-failed")); };
    image.src = url;
  });
}

async function compressImage(file) {
  const image = await loadImage(file);
  const width = image.width || image.naturalWidth;
  const height = image.height || image.naturalHeight;
  if (!width || !height) throw new Error("ai/image-decode-failed");
  let scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height));

  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("ai/image-encoding-failed");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvasBlob(canvas);
      const base64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
      if (base64.length <= MAX_IMAGE_BASE64_BYTES) {
        return {
          mimeType: "image/jpeg",
          data: base64,
          width: canvas.width,
          height: canvas.height,
          size: base64.length
        };
      }
      scale *= 0.8;
    }
  } finally {
    if (typeof image.close === "function") image.close();
  }
  throw new Error("ai/image-too-large");
}

export async function prepareAttachment(file) {
  const mimeType = getMimeType(file);
  if (!mimeType) throw new Error("ai/unsupported-file");

  if (mimeType.startsWith("image/")) {
    const image = await compressImage(file);
    return { name: file.name || "anh.jpg", originalSize: file.size || 0, ...image };
  }

  if (mimeType !== "application/pdf" && !mimeType.startsWith("audio/") && !mimeType.startsWith("video/")) {
    throw new Error("ai/unsupported-file");
  }
  if ((file.size || 0) > MAX_REQUEST_BYTES) throw new Error("ai/request-too-large");
  const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
  return {
    name: file.name || "tep",
    mimeType,
    data,
    size: data.length,
    originalSize: file.size || 0
  };
}

export function estimatePayloadBytes(payload) {
  return new TextEncoder().encode(JSON.stringify(payload)).byteLength;
}

export function getAttachmentErrorMessage(error) {
  const msg = error?.message || "";
  if (msg === "ai/unsupported-file") return "Loại tệp không được hỗ trợ. Chọn ảnh, PDF, âm thanh hoặc video.";
  if (msg === "ai/image-too-large") return "Ảnh vẫn vượt 7 MB sau khi thu nhỏ. Hãy chọn ảnh khác.";
  if (msg === "ai/request-too-large") return "Tệp quá lớn để gửi trong giới hạn 20 MB.";
  if (msg.startsWith("ai/image-")) return "Không đọc hoặc nén được ảnh này.";
  return "Không thể chuẩn bị tệp đính kèm.";
}
