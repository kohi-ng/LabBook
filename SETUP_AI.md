# Cấu hình Trợ lý AI cho LabBook (LABMANA v2)

LabBook hỗ trợ **hai nhà cung cấp (provider)** AI chuyển đổi được trong **Cài đặt → AI**:

1. **`gemini-direct` (mặc định — tương thích ngược)**: đọc API key từ Firestore `config/gemini` và gọi trực tiếp Gemini REST API (`:streamGenerateContent?alt=sse`).
2. **`firebase-ai-logic` (khuyên dùng cho bảo mật tốt hơn)**: gọi Agent Platform Gemini API qua **Firebase AI Logic SDK `13.3.0`** (nạp động), kết hợp **App Check (reCAPTCHA Enterprise)** để không lưu API key Gemini trong trình duyệt.

> **Khác biệt với LabMana-ref:** LabMana-ref khóa theo một Gmail chủ duy nhất, còn LabBook dùng **Anonymous Auth** để cả nhóm thực hành cùng nhập số liệu trên nhiều thiết bị. Do đó, bảo vệ chi phí của LabBook dựa vào **App Check Enforced + hạn mức (rate limit) + ngân sách (Budget Alerts)** thay vì khóa theo một Gmail.

---

## Phương án 1: `gemini-direct` (nhanh, dùng sẵn `config/gemini`)

1. Tạo tài liệu `config/gemini` trên Firestore với trường tối thiểu:
   ```json
   {
     "apiKey": "YOUR_GEMINI_API_KEY",
     "activeModel": "gemini-4-hydrogen"
   }
   ```
2. **Bảo mật bắt buộc khi dùng `gemini-direct`:**
   - Vì API key được trình duyệt đọc từ Firestore, hãy vào **Google Cloud Console → APIs & Services → Credentials**, chọn API key đó và đặt:
     - **Application restrictions → Websites (HTTP referrers)**: chỉ cho phép `https://<tai-khoan>.github.io/*` (và `http://localhost:*` nếu cần test local).
     - **API restrictions**: chỉ cho phép *Generative Language API*.
   - Đặt **Quotas / Rate limits** thấp và tạo **Budget Alert** trong Google Cloud Billing.
3. **Đề xuất nâng cao cho `firestore.rules` (không tự áp dụng):**
   - Hiện tại `firestore.rules` cho phép mọi `request.auth != null` (kể cả ẩn danh) đọc `config/{id}`. Nếu muốn tách riêng `config/gemini`, cân nhắc chuyển sang Phương án 2 (`firebase-ai-logic`) để không còn lưu key trong Firestore.

---

## Phương án 2: `firebase-ai-logic` (App Check + Agent Platform)

1. Nâng dự án Firebase lên gói **Blaze** (yêu cầu cho Agent Platform Gemini API và dòng Gemini 4 Neon/Carbon/Argon).
2. Trong Firebase Console: **AI Services → AI Logic → Get started** → chọn **Agent Platform Gemini API**.
3. Trong Google Cloud Console, tạo khóa **reCAPTCHA Enterprise** loại **Website** cho domain `<tai-khoan>.github.io` (không thêm `localhost` vào khóa production).
4. Trong Firebase Console → **App Check → Apps**: đăng ký Web app với provider **reCAPTCHA Enterprise**, rồi bật **Enforced** cho **AI Logic**.
5. Khi chạy local trên `localhost`/`127.0.0.1`, code tự bật `FIREBASE_APPCHECK_DEBUG_TOKEN = true`. Lấy debug token in trong DevTools Console và đăng ký tại **App Check → Manage debug tokens** (không commit debug token).
6. Mở **LabBook → Cài đặt → AI**, chọn provider **Firebase AI Logic**, dán reCAPTCHA Enterprise Site Key và bấm **Kiểm tra kết nối**.

---

## Những điều KHÔNG BAO GIỜ làm

- Không commit API key thật (`AIza...`), service-account key, hay App Check debug token vào repo.
- Không tắt App Check enforcement để "sửa nhanh".
- Không lưu tệp đính kèm (ảnh/PDF) vào `localStorage` (LabBook chỉ lưu tối đa 50 tin nhắn chữ theo từng bài).

## Cập nhật danh mục model

Danh mục model nằm duy nhất tại `js/ai/models.js` (ghi ngày `MODELS_AS_OF`). Khi Google dừng model cũ (lỗi `404`), bạn có thể chọn model mới hoặc nhập **Model ID tùy chỉnh** ngay trong popover mà không cần sửa code.
