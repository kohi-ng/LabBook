export function firestoreError(error, action, resource) {
  let cause = error;
  let code = "";
  while (cause && !code) {
    code = cause.code || "";
    cause = cause.cause;
  }
  let detail;
  if (code === "permission-denied") {
    detail = "Bạn không có quyền thực hiện thao tác này.";
  } else if (code === "not-found") {
    detail = `${resource} không tồn tại.`;
  } else if (code === "unavailable") {
    detail = "Firebase hiện không khả dụng. Vui lòng kiểm tra kết nối mạng rồi thử lại.";
  } else {
    detail = `Đã xảy ra lỗi khi ${action}${code ? ` (${code})` : ""}.`;
  }
  const wrapped = new Error(`${action}: ${detail}`);
  wrapped.cause = error;
  return wrapped;
}

export function requireFirestore(db) {
  if (!db) {
    throw new Error("Firebase chưa được cấu hình hoặc Firestore chưa khởi tạo.");
  }
}

export function requireAdmin(isAdmin) {
  if (!isAdmin) {
    throw new Error("Chỉ quản trị viên mới được thực hiện thao tác này.");
  }
}
