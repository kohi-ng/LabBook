# Hướng dẫn Hệ thống CSS — LabBook (LABMANA v2)

## 1. Cấu trúc tệp và thứ tự nạp (`index.html`)

LabBook không dùng bước build/bundler; các tệp CSS được nạp trực tiếp bằng `<link>` theo thứ tự tầng (cascade):

1. `css/tokens.css` — Biến `:root` (màu, khoảng cách, cỡ chữ, bo góc, bóng đổ, `z-index`, dark mode tùy chọn).
2. `css/base.css` — Reset, typography, `:focus-visible`, `.hidden`, `.sr-only`, `prefers-reduced-motion`.
3. `css/layout.css` — Khung cố định: `.topbar`, `.bottom-nav`, `.banner`, `#app`, `.progress-menu`.
4. `css/components.css` — Thành phần tái sử dụng: `.btn`, `.link-btn`, `.chip`, `.inp`, `.card`, `.list`, `.row`, `.text-table`, `.modal`, `.toast`, `.empty-state`, `.skeleton`.
5. `css/tab-planner.css` — Tab Kế hoạch & Step Editor.
6. `css/tab-sop.css` — Tab Quy trình (`.tabs`, `.toc-strip`, `.sopstep`, ảnh).
7. `css/tab-calc.css` — Tab Pha chế (`.bt-*`).
8. `css/tab-settings.css` — Tab Cài đặt (`.settings-group`, `.members`, `.report-*`).
9. `css/ai.css` — Toàn bộ Tab AI (`.ai-*`) & AI Compose (`.ai-compose-*`).
10. `css/lab3d.css` — Player mô phỏng 3D (chủ đề studio tối độc lập).
11. `css/intro.css` — Màn hình chào phiên mới.

## 2. Quy ước viết CSS

- **Luôn dùng token** từ `css/tokens.css` (`--bg`, `--surface-2`, `--surface-3`, `--line`, `--line-strong`, `--ink`, `--ink-soft`, `--muted`, `--accent`, `--accent-soft`, `--ok`, `--warn`, `--err`, `--sp-*`, `--r-*`, `--z-*`). Không viết màu hex rời trong các tệp ngoài `tokens.css`, `lab3d.css`, `intro.css`.
- **Không dùng `!important`** (chỉ cho phép ở `.hidden` và `prefers-reduced-motion` trong `base.css`).
- **Tiền tố theo khối (block)**: `.ai-*` cho AI, `.sop-*` cho Quy trình, `.bt-*` cho Pha chế, `.pm-*` cho Menu Tiến trình, `.se-*` cho Step Editor. Giữ độ sâu selector ≤ 3 cấp.
- **Mobile-first & chạm một tay**: mọi nút/link tương tác có vùng chạm tối thiểu `var(--tap-min)` (`44px`), tôn trọng `env(safe-area-inset-*)`, và bọc hiệu ứng `:hover` trong `@media (hover: hover)`.

## 3. Cách thêm thành phần mới

1. Kiểm tra `css/components.css` trước khi tạo class mới (dùng lại `.btn`, `.chip`, `.card`, `.inp`, `.notice`).
2. Nếu là style riêng của một tab, đặt đúng tệp `css/tab-<tên>.css` hoặc `css/ai.css`.
3. Nếu tạo thêm tệp CSS mới, nhớ thêm vào `index.html` **và** mảng `SHELL` trong `sw.js`, đồng thời tăng `VERSION` của `sw.js`.
