# Prompt 4 — JSON v1, Validator và Firestore Data Layer

Tiếp tục dự án LabBook trên nhánh `feat/v1-foundation`. Xây dựng chuẩn JSON v1, bộ kiểm định độc lập và tầng đọc/ghi Firestore cho `catalog` và `units`. Không làm UI ở bước này.

## 0. Kiểm tra hiện trạng

Đọc `.github/copilot-instructions.md`, `package.json`, `firestore.rules`, `js/config/constants.js`, `js/core/firebase.js`, `js/core/auth.js`, `tests/isolation.test.mjs`; xác nhận nhánh `feat/v1-foundation`. Sau khi tạo file thật trong `schema/`, `examples/`, `js/schema/`, `js/data/`, xóa `.gitkeep` tương ứng và dọn `css/.gitkeep` nếu còn.

## 1. Chuẩn JSON v1

Tạo `schema/unit.v1.schema.json` theo JSON Schema Draft 2020-12. Unit phải khớp rules (`schemaVersion: 1`, `sections` là mảng) và giới hạn `MAX_UNIT_BYTES`.

- `schemaVersion`: số nguyên `1`.
- `id`: slug Firestore ID, `[a-z0-9-]`, dài 3–80 ký tự.
- `status`: `draft` hoặc `published`, mặc định chuẩn hóa là `draft`.
- `mode`: `lecture`, `practice`, `assignment`, `sop`; nhận thêm `cyberbook`, `test`, `highend_test`, `ebook_outsource` với warning rằng trình chiếu v1 dùng fallback cơ bản.
- `subject`, `chapter`: `{ id: slug, title: string, order?: number }`.
- `code`: mã chỉ mục ngắn; `title`: tiêu đề không rỗng; `summary?`: tối đa 300 ký tự; `tags?`: mảng chuỗi không rỗng, mặc định `[]`; `order?`: mặc định `0`.
- `sections`: mảng không rỗng, mỗi mục có slug `id` duy nhất trong bài, `label`, `title`, `blocks`.
- `ext?`: object mở rộng; giữ nguyên field không nhận biết như `neuralLinks`, `examWeight`, `agenticConfig`.

Các block v1:

- `text`: `{ type, body }`
- `callout`: `{ type, tone: "info" | "warn" | "note", title?, body }`
- `formula`: `{ type, latex, caption? }`
- `steps`: `{ type, title?, items: [{ label?, text, note? }] }`, items không rỗng.
- `quiz`: `{ type, question, options: string[] (>=2), answerIndex: integer, explanation? }`
- `image`: `{ type, src, alt, caption? }`; `src` chỉ là HTTPS hoặc đường dẫn tương đối an toàn, không bắt đầu `/`, không có `..`.
- Block lạ như `boolean_gate`, `step_audit`, `walkthrough_script` được chấp nhận nhưng cảnh báo sẽ dùng fallback an toàn.

## 2. Validator độc lập

Tạo `js/schema/validator.js`, ES Module thuần, chỉ import `../config/constants.js`, không import Firebase/CDN.

Export `validateUnit(input)`, nhận JSON string hoặc object và trả `{ ok, errors: [{ path, message }], warnings: [{ path, message }], normalized, bytes }`. Chuẩn hóa mặc định `status`, `tags`, `order`; tính bytes UTF-8 sau JSON stringify; báo lỗi nếu vượt `MAX_UNIT_BYTES`. Bắt lỗi JSON, schemaVersion, sections rỗng, section ID trùng, quiz answer ngoài biên và image URL nguy hiểm. Messages viết tiếng Việt và chỉ path cụ thể.

## 3. Firestore Data Layer

Tạo `js/data/catalog.js` và `js/data/units.js`, dùng Firebase modular SDK 10.12.2, `db` từ `../core/firebase.js`, collection từ `COLLECTIONS`. Không truy cập localStorage trực tiếp. Mọi lỗi Firestore phải được bắt và ném lại thành Error tiếng Việt, phân biệt `permission-denied`, `not-found`, `unavailable`.

### `catalog.js`

Mỗi document `catalog/{subjectId}` có `{ id, title, order, updatedAt, chapters: [{ id, title, order, units: [{ id, code, title, mode, summary, tags, order, sectionCount, updatedAt }] }] }`. `updatedAt` ở root dùng `serverTimestamp()`; timestamp của unit trong mảng phải là ISO string.

Export `listCatalog({ forceRefresh = false } = {})` (cache RAM, sắp xếp theo order rồi title), `invalidateCatalogCache()`, `getSubjectCatalog(subjectId)`, `syncUnitToCatalog(unit)` và `removeUnitFromCatalog(unitId, subjectId?)`. Chỉ unit published được upsert; draft bị gỡ. Dọn chapter/subject rỗng; nếu subject rỗng thì xóa document. Gỡ unit không có subjectId bằng cách tìm trong catalog. Invalidate cache sau khi ghi.

### `units.js`

Export `getUnit(unitId, { forceRefresh = false } = {})`, `invalidateUnitCache(unitId?)`, `listAllUnitsForAdmin()`, `saveUnit(rawUnit, actorUser)`, `deleteUnit(unitId)`.

`saveUnit` kiểm định trước khi ghi; nếu invalid thì ném lỗi, không ghi. Nếu document đã tồn tại, lưu snapshot tại `units/{id}/versions/{timestampId}` với `{ archivedAt: serverTimestamp(), archivedBy: actorUser?.uid ?? null, snapshot: prevData }`; sau đó ghi normalized unit cùng `updatedAt` và `updatedBy`. Khi metadata taxonomy thay đổi, dọn placement cũ trong catalog; sau đó đồng bộ catalog và invalidate cache. Trả `{ unit, warnings, bytes, versioned }`.

`deleteUnit` xóa document, gỡ khỏi catalog và invalidate cache. Danh sách Admin gồm metadata rút gọn và sắp xếp mới nhất trước.

## 4. Ví dụ và test

Tạo:

- `examples/hpt-c02-u01.json`: lecture đã publish, Hóa phân tích — chuẩn độ axit yếu bằng bazơ mạnh; 3 sections có text, formula, callout, quiz.
- `examples/hvc-c01-u01.json`: SOP đã publish; 2 sections có steps, callout, text.
- `tests/validator.test.mjs`: Node thuần, dùng `node:assert/strict` và `node:fs`. Test examples, JSON sai, schemaVersion thiếu/sai, sections rỗng, duplicate section ID, quiz answer ngoài biên, javascript/absolute image src, vượt byte limit, future block/mode warnings.

Cập nhật scripts mà giữ `check:isolation`: thêm `test:validator` và `test` chạy cả isolation lẫn validator.

## 5. Ràng buộc nghiệm thu

Không sửa `firestore.rules`, không sửa view UI. Tuân thủ `.github/copilot-instructions.md`; chạy `npm test` và báo kết quả cùng danh sách file tạo/sửa.
