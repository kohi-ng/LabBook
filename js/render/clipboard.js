import { toast } from "../ui/dom.js";

export async function copyTextToClipboard(value, successMessage = "Đã sao chép.") {
  const text = String(value ?? "");
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      const previousFocus = document.activeElement;
      textarea.value = text;
      textarea.setAttribute("aria-hidden", "true");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      previousFocus?.focus?.();
      if (!copied) throw new Error("Trình duyệt không cho phép sao chép.");
    }
    toast(successMessage);
    return true;
  } catch {
    toast("Không thể sao chép nội dung. Hãy thử chọn và sao chép thủ công.");
    return false;
  }
}
