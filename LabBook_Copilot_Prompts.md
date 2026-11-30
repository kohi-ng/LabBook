# LabBook — Bộ prompt cho GitHub Copilot (Bước 0 → 1, bản dùng repo thật)

Repo: `kohi-ng/LabBook`. Hiện trạng đã kiểm tra: nhánh `main` chỉ có một commit `e1e85f6` ("init LabBook from LabMana Simple-Version"), nội dung trùng khớp LabMana Simple-Version, chưa có `.gitignore`, `.github`, `package.json`. Nhánh `v1-foundation` **chưa có trên remote**, nên Bước 0 có lệnh tạo.

Cách làm: phát triển **tại chỗ** trên nhánh `v1-foundation`. Không có thư mục `_reference/`. Mã LabMana cũ được giữ bằng **git tag `labmana-base`**, cần xem thì đọc bằng `git show labmana-base:<đường-dẫn>`.

Dùng **Copilot Agent mode** trong VS Code. Chạy lần lượt, xem diff và commit sau mỗi prompt. Không dán cả ba prompt một lượt.

## Thứ tự thực hiện

1. Làm tay **Bước 0** (git, Firebase Console, GitHub).
2. Prompt 1 sẽ tạo `.github/copilot-instructions.md` từ **Mục A** (hoặc bạn tự tạo trước để Copilot đọc ngay từ prompt đầu).
3. **Prompt 1** (dọn repo, dựng khung) → commit.
4. **Prompt 2** (Firebase, Auth, Rules) → commit.
5. **Prompt 3** (Shell UI, router, không bottom-nav) → commit.
6. **Bước 0b** (thêm admin), rồi nghiệm thu theo **Mục E**.
7. Mở Pull Request `v1-foundation` → `main`.

---

## Bước 0 — Việc làm tay (Copilot không làm được)

**Git (tại máy)**
```bash
git clone https://github.com/kohi-ng/LabBook.git && cd LabBook
git tag labmana-base e1e85f6
git checkout -b v1-foundation
git push -u origin v1-foundation --tags
```

**GitHub**
- Settings → Pages → Source: **GitHub Actions**. (Nếu trước đó Pages đang chạy từ nhánh `main` thì đổi sang đây.)
- Muốn Pages deploy từ `v1-foundation` để thử trên điện thoại: Settings → Environments → `github-pages` → Deployment branches → thêm `v1-foundation`. Không bắt buộc, vì có thể thử bằng localhost và chỉ deploy sau khi merge.
- Địa chỉ app sẽ là `https://kohi-ng.github.io/LabBook/` (có đường dẫn con).

**Firebase Console — dùng project MỚI, tuyệt đối không dùng `labmana-ecd8e`**
1. Add project mới (ví dụ `labbook-xxxx`), có thể tắt Analytics.
2. Project settings → Your apps → Web `</>` → đặt tên **LabBook** → copy `firebaseConfig` (cần: `apiKey`, `authDomain`, `projectId`, `appId`, `messagingSenderId`).
3. Authentication → Sign-in method → bật **Google**, chọn support email.
4. Authentication → Settings → **Authorized domains** → thêm `kohi-ng.github.io` (`localhost` đã có sẵn).
5. Firestore Database → Create database → **production mode** → region gần Việt Nam (ví dụ `asia-southeast1`).

**Bước 0b — sau khi Prompt 3 chạy được**
1. Đăng nhập bằng tài khoản Google của bạn, mở menu avatar, bấm sao chép **UID**.
2. Firestore Console → tạo collection `admins` → Document ID = UID vừa copy → thêm một field bất kỳ (ví dụ `note: "owner"`).
3. Tải lại app: huy hiệu phải đổi thành **admin** và menu avatar xuất hiện mục **Quản trị**.
4. Dán nội dung `firestore.rules` vào tab Rules → Publish (hoặc `firebase deploy --only firestore:rules`).

> Lưu ý cô lập: LabMana và LabBook cùng nằm ở origin `kohi-ng.github.io`, nên **localStorage dùng chung giữa hai app**. Vì vậy mọi key của LabBook bắt buộc có tiền tố `labbook_`.

---

## Mục A — `.github/copilot-instructions.md`

````markdown
# LabBook — Quy tắc cố định cho mọi thay đổi

## Dự án
LabBook là web app thư viện học liệu JSON-driven, giao diện tối giản, tối ưu Mobile và PC.
Đây là dự án ĐỘC LẬP, phát triển trên nhánh `v1-foundation`. Nền ban đầu là LabMana Simple-Version, nay được giữ lại ở git tag `labmana-base`.
Chỉ đọc mã cũ khi cần bằng `git show labmana-base:<đường-dẫn>` để học ý tưởng. Không copy nguyên file, không khôi phục file cũ vào cây làm việc.

## Cô lập tuyệt đối với LabMana
- Không dùng chuỗi "labmana" (mọi kiểu viết hoa/thường) trong mã nguồn ngoài `docs/`, `README.md`, `.github/`.
- Không dùng firebaseConfig hoặc projectId của LabMana (`labmana-ecd8e`).
- LabMana và LabBook cùng origin `kohi-ng.github.io`, nên localStorage dùng chung. Mọi key localStorage/sessionStorage phải đi qua `js/core/storage.js` (tiền tố `labbook_`). Cấm gọi trực tiếp `localStorage`, `sessionStorage` ở nơi khác.
- IndexedDB tên `labbook-db`. Firebase app name `labbook`. Cache Service Worker (nếu có) tên `labbook-v1-*`.

## Kỹ thuật
- Vanilla HTML/CSS/JS, ES Modules, KHÔNG build step, KHÔNG framework, chạy thẳng trên GitHub Pages.
- App chạy ở đường dẫn con `/LabBook/`: dùng **đường dẫn tương đối** (`css/...`, `js/...`), KHÔNG bắt đầu bằng `/`.
- Firebase Web SDK modular, ghim phiên bản 10.12.2 từ `https://www.gstatic.com/firebasejs/10.12.2/...`.
- Thư viện CDN khác phải ghim phiên bản cụ thể, không dùng `latest`.
- Chuỗi hiển thị cho người dùng bằng tiếng Việt. Tên biến, hàm, file bằng tiếng Anh.
- Không dùng `innerHTML` với dữ liệu động. Dùng `textContent` hoặc helper `h()` trong `js/ui/dom.js`.
- Không dùng inline event handler (`onclick="..."`).
- Mọi thao tác Firebase phải có `try/catch` và thông báo lỗi dễ hiểu.

## UI/UX
- Nền sáng, sạch, tương phản rõ, font Inter, KHÔNG có yếu tố trang trí gây xao nhãng.
- **KHÔNG có bottom navigation** và không có phần tử cố định ở đáy màn hình.
- Mobile: chỉ mục ở đầu màn hình, mỗi lần hiển thị đúng một mục con, không cuộn dài.
- PC (≥1024px): cây mục lục bên trái, nội dung ở giữa, bố cục thoáng.
- Tap target tối thiểu 44px, có `:focus-visible`, tôn trọng `prefers-reduced-motion`, xử lý `safe-area-inset-*`.

## Phạm vi Giai đoạn 1
Chỉ làm: Auth + RBAC, Library Home, JSON Importer/Validator, Basic Renderer v1.
KHÔNG làm: cyberbook, test/highend_test, ebook_outsource, AI, Agentic Mode, tiến độ học tập.
Chỉ để chừa chỗ mở rộng (registry, `ext`, thư mục), không viết tính năng đó.

## Git
Làm việc trên nhánh `v1-foundation`, không commit trực tiếp vào `main`. Commit nhỏ, thông điệp dạng `feat:`, `chore:`, `docs:`.
````

---

## Prompt 1 — Dọn repo và dựng khung

````text
Bạn là System Architect + Frontend/Firebase Engineer. Repo hiện đang ở nhánh `v1-foundation` và còn nguyên mã LabMana Simple-Version (tag `labmana-base` trỏ tới commit gốc). Hãy dọn sạch và dựng khung LabBook ngay trong repo này. Làm đúng theo từng mục, không thêm tính năng ngoài danh sách.

## 0. Kiểm tra trước khi làm
- Chạy `git branch --show-current`: phải là `v1-foundation`. Nếu không, dừng lại và báo tôi.
- Chạy `git tag -l labmana-base`: phải có tag. Nếu không, chạy `git tag labmana-base e1e85f6`.

## 1. Dọn mã LabMana cũ
Dùng `git rm -r` xóa TOÀN BỘ file hiện có ở gốc repo (trừ `.git` và `.github` nếu có): `GAS/`, `css/style.css`, `examples/*`, `js/*`, `firestore.rules` cũ, `formbaocao.html`, `index.html` cũ, `README.md` cũ, `SCHEMA.md`, `sw.js`, `tests/*`.
- KHÔNG tạo thư mục `_reference/`. Mã cũ đã được giữ bằng tag `labmana-base`.
- Khi cần xem ý tưởng cũ, dùng `git show labmana-base:<đường-dẫn>`; không khôi phục file vào cây làm việc.
- Sau bước này, gốc repo chỉ còn `.git` (và `.github`).

## 2. Tạo cây thư mục mới (file chưa có nội dung thật thì dùng `.gitkeep`)
```
/
├─ index.html
├─ package.json
├─ .gitignore
├─ README.md
├─ firebase.json                (làm ở Prompt 2)
├─ firestore.rules              (làm ở Prompt 2)
├─ firestore.indexes.json       (làm ở Prompt 2)
├─ .github/
│  ├─ copilot-instructions.md
│  └─ workflows/pages.yml
├─ docs/SETUP.md
├─ schema/.gitkeep
├─ examples/.gitkeep
├─ css/                         (làm ở Prompt 3)
├─ js/
│  ├─ main.js                   (làm ở Prompt 3)
│  ├─ config/constants.js
│  ├─ core/storage.js
│  ├─ data/.gitkeep
│  ├─ schema/.gitkeep
│  ├─ render/blocks/.gitkeep
│  └─ ui/admin/.gitkeep
└─ tests/isolation.test.mjs
```

## 3. Nội dung các file thật của Prompt này

**.github/copilot-instructions.md**: nếu chưa có thì tạo với nội dung tôi dán ngay bên dưới prompt này (Mục A). Nếu đã có thì giữ nguyên.

**package.json**: `"name": "labbook"`, `"private": true`, `"type": "module"`, không có dependencies. Scripts: `"check:isolation": "node tests/isolation.test.mjs"`, `"serve": "npx --yes serve ."`.

**.gitignore**: `node_modules/`, `.DS_Store`, `.firebase/`, `*.log`, `.env*`, `dist/`.

**js/config/constants.js** (export hằng, có chú thích tiếng Việt):
- `APP_NAME = "LabBook"`
- `STORAGE_PREFIX = "labbook_"`
- `IDB_NAME = "labbook-db"`
- `FIREBASE_APP_NAME = "labbook"`
- `COLLECTION_PREFIX = ""` (chú thích: chỉ đặt "labbook_" nếu buộc dùng chung project Firebase với dự án khác)
- `COLLECTIONS = { admins, users, catalog, units }` mỗi giá trị = `COLLECTION_PREFIX + tên`
- `SCHEMA_VERSION = 1`
- `MAX_UNIT_BYTES = 900000`
- `ROLES = { ADMIN: "admin", STUDENT: "student" }`

**js/core/storage.js**: wrapper `get(key, fallback)`, `set(key, value)`, `remove(key)`, `keys()`. Tự thêm `STORAGE_PREFIX`, lưu JSON, bọc `try/catch` (Safari private mode), tự fallback sang `Map` trong bộ nhớ khi localStorage không dùng được. `keys()` chỉ trả key có tiền tố `labbook_` (không đụng key của app khác cùng origin). Đây là NƠI DUY NHẤT được phép chạm `localStorage`.

**tests/isolation.test.mjs** (Node thuần, không dependency): quét mọi file văn bản trong repo, bỏ qua `.git`, `node_modules`, `dist`, `docs`, `.github`, `README.md` và chính file test. Fail (exit 1, in file + dòng) nếu:
- có chuỗi khớp `/labmana/i` hoặc `labmana-ecd8e`;
- có `localStorage`, `sessionStorage` ở file khác `js/core/storage.js`;
- có `href="/` hoặc `src="/` (đường dẫn tuyệt đối, làm hỏng khi chạy ở `/LabBook/`).
Pass thì in "Isolation OK".

**.github/workflows/pages.yml**: trigger `push` vào `main` và `v1-foundation`, cộng `workflow_dispatch`. `permissions: contents: read, pages: write, id-token: write`. Job `build`: `actions/checkout@v4`, chạy `npm run check:isolation`, rồi shell tạo `dist/` và copy vào đúng các mục sau nếu tồn tại: `index.html`, `manifest.webmanifest`, `css/`, `js/`, `schema/`, `examples/` (TUYỆT ĐỐI không copy `docs`, `tests`, `.github`), rồi `actions/upload-pages-artifact@v3` với `path: dist`. Job `deploy`: `actions/deploy-pages@v4`, environment `github-pages`.

**index.html**: tạm thời chỉ là khung tối thiểu hợp lệ (`lang="vi"`, viewport có `viewport-fit=cover`, title "LabBook", `<div id="app"></div>`, `<script type="module" src="js/main.js">`). Đường dẫn tương đối. Prompt 3 sẽ hoàn thiện.

**README.md**: giới thiệu ngắn LabBook, cách chạy local (`npm run serve` hoặc Live Server, vì ES Modules cần HTTP), cách deploy Pages, trỏ tới `docs/SETUP.md`. Ghi rõ: dự án khởi đầu từ LabMana Simple-Version (tag `labmana-base`) nhưng đã viết lại độc lập.

**docs/SETUP.md**: chép lại các bước thủ công sau (tiếng Việt, đánh số rõ):
1. Tạo project Firebase MỚI (không dùng chung project cũ), tạo Web app "LabBook", lấy firebaseConfig.
2. Bật Google Sign-In; thêm `kohi-ng.github.io` vào Authorized domains.
3. Tạo Firestore (production mode), chọn region gần.
4. Dán firebaseConfig vào `js/config/firebase-config.js`.
5. Đăng nhập, copy UID ở menu avatar, tạo document `admins/{UID}` (thêm 1 field bất kỳ).
6. Publish `firestore.rules`.
7. Bật GitHub Pages với Source = GitHub Actions.
Giải thích ngắn vì sao dùng collection `admins` thay vì custom claims: chạy được trên gói Spark, không cần Cloud Function. Thêm lưu ý: LabBook và LabMana cùng origin nên phải giữ tiền tố `labbook_`.

## 4. Ràng buộc
- Chưa viết bất kỳ logic Firebase, UI hay router nào ở Prompt này.
- Không tạo `manifest.webmanifest`, `sw.js`.
- Không import hay copy lại bất kỳ dòng nào từ mã LabMana cũ.
- Chạy `npm run check:isolation` và báo kết quả.

## 5. Kết thúc
Liệt kê cây thư mục cuối cùng (`git status --short` và `tree` hoặc tương đương) và kết quả check:isolation.
````

---

## Prompt 2 — Firebase, Auth, Firestore Rules

````text
Tiếp tục dự án LabBook (nhánh `v1-foundation`). Hãy dựng tầng Firebase + Đăng nhập Google + Phân quyền. Tuân thủ `.github/copilot-instructions.md`. Chưa làm UI (Prompt 3 sẽ làm), nhưng module phải sẵn sàng để UI dùng.

Tham khảo ý tưởng cache ngoại tuyến bằng `git show labmana-base:js/firebase.js`, nhưng viết mới và KHÔNG mang theo `firebaseConfig`, đăng nhập ẩn danh hay tên project của bản cũ.

## 1. js/config/firebase-config.js
Export `firebaseConfig` với giá trị placeholder: `apiKey: "YOUR_API_KEY"`, `authDomain: "YOUR_PROJECT_ID.firebaseapp.com"`, `projectId: "YOUR_PROJECT_ID"`, `messagingSenderId: "YOUR_SENDER_ID"`, `appId: "YOUR_APP_ID"`. Không có `storageBucket`, `measurementId`. Export `isConfigured` = true khi không còn giá trị nào bắt đầu bằng `YOUR_`. Chú thích đầu file: "Dán config của project Firebase MỚI của LabBook. KHÔNG dùng config của dự án khác."

## 2. js/core/firebase.js
- Import `initializeApp` (firebase-app), `getAuth`, `GoogleAuthProvider` (firebase-auth), `initializeFirestore`, `persistentLocalCache`, `persistentMultipleTabManager`, `getFirestore` (firebase-firestore), tất cả từ `https://www.gstatic.com/firebasejs/10.12.2/...`.
- `initializeApp(firebaseConfig, FIREBASE_APP_NAME)`.
- Firestore: `initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`; nếu lỗi thì `console.warn` và fallback `getFirestore(app)`.
- Export `app`, `auth`, `db` (null nếu chưa `isConfigured`) và `provider` (GoogleAuthProvider, `setCustomParameters({ prompt: "select_account" })`).
- Không đăng nhập ẩn danh ở bất kỳ đâu.

## 2b. js/core/auth.js
Store nhỏ có subscribe/notify, state gồm:
`{ status: "loading" | "signed_out" | "signed_in" | "error" | "not_configured", user: {uid, email, displayName, photoURL} | null, isAdmin: boolean, role: "admin" | "student" | null, error: string | null }`

Export: `getState()`, `subscribe(fn)` (trả hàm hủy), `signInWithGoogle()`, `signOutUser()`, `initAuth()`.

Hành vi:
- `initAuth()`: nếu `!isConfigured` → status `not_configured`. Ngược lại dùng `setPersistence(auth, browserLocalPersistence)` rồi `onAuthStateChanged`.
- `signInWithGoogle()`: thử `signInWithPopup`. Nếu lỗi `auth/popup-blocked` hoặc `auth/operation-not-supported-in-this-environment` → chuyển sang `signInWithRedirect`, và xử lý `getRedirectResult` khi tải lại trang. Bỏ qua im lặng `auth/popup-closed-by-user` và `auth/cancelled-popup-request`. Lỗi `auth/unauthorized-domain` → thông báo tiếng Việt: "Tên miền này chưa được thêm vào Authorized domains trong Firebase." Các lỗi khác → thông báo tiếng Việt chung kèm mã lỗi.
- Khi có user: gọi `ensureUserProfile(user)` rồi `checkAdmin(uid)` rồi cập nhật state thành `signed_in`.
- `ensureUserProfile`: `getDoc(users/{uid})`. Nếu chưa có → `setDoc` với `{ email, displayName, photoURL, role: "student", createdAt: serverTimestamp(), lastLoginAt: serverTimestamp() }`. Nếu đã có → `updateDoc` CHỈ các trường `displayName`, `photoURL`, `lastLoginAt` (TUYỆT ĐỐI không gửi `role` khi cập nhật). Lỗi ở bước này chỉ `console.warn`, không chặn đăng nhập.
- `checkAdmin(uid)`: `getDoc(admins/{uid})`, tồn tại → admin. Lỗi `permission-denied` hoặc offline → coi là không phải admin (nhưng nếu offline mà đã có cache thì dùng cache).
- `role` = `"admin"` nếu `isAdmin`, ngược lại `"student"`.
- `signOutUser()`: `signOut`, xóa state.
- Tên collection lấy từ `COLLECTIONS` trong constants, không viết cứng.

## 3. firestore.rules (dán đúng nội dung, có thể thêm chú thích tiếng Việt)
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function signedIn() { return request.auth != null; }
    function isAdmin()  { return signedIn() &&
      exists(/databases/$(db)/documents/admins/$(request.auth.uid)); }

    match /admins/{uid} {
      allow read: if signedIn() && request.auth.uid == uid;
      allow write: if false;
    }
    match /users/{uid} {
      allow read: if signedIn() && (request.auth.uid == uid || isAdmin());
      allow create: if signedIn() && request.auth.uid == uid
                    && request.resource.data.role == "student";
      allow update: if signedIn() && request.auth.uid == uid
                    && request.resource.data.role == resource.data.role;
      allow delete: if false;
      match /progress/{unitId} {
        allow read, write: if signedIn() && request.auth.uid == uid;
      }
    }
    match /catalog/{subjectId} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }
    match /units/{unitId} {
      allow read: if signedIn() && (resource.data.status == "published" || isAdmin());
      allow create, update: if isAdmin()
                            && request.resource.data.schemaVersion == 1
                            && request.resource.data.sections is list;
      allow delete: if isAdmin();
      match /versions/{v} { allow read, write: if isAdmin(); }
    }
    match /{document=**} { allow read, write: if false; }
  }
}
```
Thêm chú thích đầu file giải thích: quyền admin dựa trên sự tồn tại của `admins/{uid}`; bản nháp (`status != "published"`) chỉ admin đọc được; `catalog` chỉ chứa bài đã xuất bản.

## 4. Các file cấu hình Firebase
- `firestore.indexes.json`: `{ "indexes": [], "fieldOverrides": [] }`
- `firebase.json`: chỉ có `firestore` (`rules`: `firestore.rules`, `indexes`: `firestore.indexes.json`). KHÔNG có hosting.
- `.firebaserc`: `{ "projects": { "default": "YOUR_PROJECT_ID" } }`

## 5. Ràng buộc
- Chưa đọc `catalog`/`units` ở bước này.
- Không có đăng nhập ẩn danh, không có đăng nhập email/mật khẩu.
- Không dùng `innerHTML`, không thêm thư viện ngoài Firebase.
- Chạy `npm run check:isolation`.

## 6. Kết thúc
Tóm tắt API công khai của `auth.js` (hàm, state) để Prompt sau dùng, và nhắc tôi dán firebaseConfig thật.
````

---

## Prompt 3 — Shell UI, Router, KHÔNG bottom-nav

````text
Tiếp tục dự án LabBook (nhánh `v1-foundation`). Dựng khung giao diện (shell) + router + màn hình đăng nhập + màn hình giữ chỗ. Tuân thủ `.github/copilot-instructions.md`. Có thể xem ý tưởng giao diện sáng, sạch bằng `git show labmana-base:css/style.css` (khoảng 80 phần đầu là biến màu), nhưng VIẾT MỚI, không copy.

## 1. Quy tắc điều hướng (rất quan trọng)
- **Không có bottom navigation**, không có phần tử `position: fixed` ở đáy. Không để `padding-bottom` thừa cho thanh đáy.
- Topbar cố định phía trên (cao 56px + safe-area top), gồm từ trái sang phải: nút ☰ (mở mục lục), thương hiệu "LabBook" (link về `#/`), nút tìm kiếm (giữ chỗ, `aria-disabled`, chưa hoạt động), nút avatar.
- Dưới topbar có `<div id="subbar">` sticky, hiện trống, dành cho thanh chip mục con và mũi tên ‹ › của màn hình Unit sau này.
- **Mobile (<1024px)**: mục lục là drawer trượt từ trái + backdrop; đóng bằng backdrop, Escape, hoặc khi đổi route. Khi mở thì khóa cuộn nền.
- **PC (≥1024px)**: mục lục là sidebar cố định rộng 280px bên trái; nút ☰ thu gọn/mở rộng sidebar và nhớ trạng thái qua `storage.js`.
- Vùng nội dung: căn giữa, `max-width` khoảng 760px cho màn hình Unit và khoảng 960px cho Library.
- Nội dung drawer/sidebar lúc này là giữ chỗ: "Mục lục sẽ hiển thị ở đây (Bước 2)".

## 2. File cần tạo
```
index.html                (hoàn thiện)
css/tokens.css  css/base.css  css/layout.css  css/components.css
js/main.js
js/core/router.js
js/ui/dom.js              (helper h(tag, attrs, ...children), clear(el), toast(msg), có sẵn chống XSS)
js/ui/shell.js            (topbar, drawer/sidebar, avatar menu)
js/ui/views/login.js
js/ui/views/library.js    (giữ chỗ)
js/ui/views/unit.js       (giữ chỗ)
js/ui/views/admin.js      (giữ chỗ)
js/ui/views/notfound.js
```

**css/tokens.css** (biến CSS, nền sáng):
`--bg:#fff; --surface:#fff; --surface-2:#f8f9fa; --line:#e8eaed; --line-strong:#dadce0; --ink:#202124; --ink-soft:#3c4043; --muted:#5f6368; --accent:#1a73e8; --accent-ink:#1557b0; --accent-soft:#e8f0fe; --ok:#188038; --warn:#b06000; --err:#d93025; --r:8px; --r-lg:14px; --top-h:56px; --side-w:280px;` Font Inter (Google Fonts, kèm fallback system-ui), kích thước nền 16px, `line-height` 1.5.

**index.html**: thêm Inter từ Google Fonts, 4 file CSS (đường dẫn tương đối), `<meta name="theme-color" content="#ffffff">`, khung `<header class="topbar">`, `<div id="subbar">`, `<aside id="toc">`, `<div id="backdrop">`, `<main id="view" tabindex="-1">`, `<div id="toast-root">`, `<script type="module" src="js/main.js">`. Chưa tải KaTeX/marked (để Bước 4).

## 3. Router (js/core/router.js)
Hash router, các route:
- `#/` → library
- `#/s/:subjectId` → library (đã lọc theo môn)
- `#/u/:unitId/:sectionIdx?` → unit
- `#/admin` → admin
- `#/admin/import` → admin (giữ chỗ importer)
- còn lại → notfound
API: `startRouter(onRoute)`, `navigate(hash)`, `currentRoute()`. Mỗi lần đổi route: cuộn về đầu, đóng drawer, đưa focus vào `#view`.

## 4. Luồng hiển thị (js/main.js)
- Gọi `initAuth()`, `subscribe` để render lại theo state.
- `not_configured` → banner cảnh báo toàn trang: "Chưa cấu hình Firebase. Mở `js/config/firebase-config.js` và dán config của project LabBook (xem docs/SETUP.md)."
- `loading` → màn hình chờ đơn giản (không hiệu ứng rườm rà).
- `signed_out` / `error` → màn hình **login**: thẻ giữa màn hình, tên LabBook, một dòng mô tả, nút "Đăng nhập bằng Google", vùng hiển thị lỗi (`role="alert"`). Ẩn topbar menu, drawer và sidebar khi chưa đăng nhập.
- `signed_in` → hiện shell đầy đủ và render view theo route.
- Guard: route `#/admin*` mà không phải admin → chuyển về `#/` kèm toast "Bạn không có quyền truy cập khu vực này."

## 5. Avatar menu (trong shell.js)
Nút avatar (ảnh `referrerpolicy="no-referrer"`, lỗi ảnh thì hiện chữ cái đầu). Bấm mở popover gồm: tên, email, huy hiệu vai trò (`admin`/`student`), dòng **UID** kèm nút "Sao chép" (Clipboard API, có fallback), mục **Quản trị** (chỉ hiện khi `isAdmin`, link `#/admin`), nút **Đăng xuất**. Đóng bằng Escape hoặc bấm ra ngoài. Có `aria-haspopup`, `aria-expanded`, quản lý focus.

## 6. Màn hình giữ chỗ
- **library**: tiêu đề "Thư viện", trạng thái rỗng "Thư viện đang trống". Nếu `isAdmin` thì có link "Nhập bài giảng bằng JSON" trỏ tới `#/admin/import`.
- **unit**: hiện `unitId` và `sectionIdx` đọc từ route, ghi chú "Trình chiếu sẽ có ở Bước 4".
- **admin**: tiêu đề "Quản trị", hai mục giữ chỗ "Danh sách bài" và "Nhập JSON" (chưa hoạt động).
- **notfound**: thông báo và link về trang chủ.

## 7. Yêu cầu chất lượng
- Mọi nội dung động (tên, email) chỉ qua `textContent`/`h()`, không dùng `innerHTML`.
- Không inline handler, không `localStorage` trực tiếp (dùng `storage.js`).
- Đường dẫn tương đối để chạy được ở `https://kohi-ng.github.io/LabBook/`.
- Tap target ≥ 44px, `:focus-visible` rõ ràng, `prefers-reduced-motion` tắt transition.
- `body` không có `padding-bottom` cho thanh đáy; dùng `env(safe-area-inset-*)` cho topbar và drawer.
- Thử ở 375px và 1280px: không cuộn ngang, không có thanh nào dính đáy.
- Chạy `npm run check:isolation` và báo kết quả.

## 8. Kết thúc
Tóm tắt các file đã tạo và cách chạy thử local (`npm run serve`).
````

---

## Mục E — Nghiệm thu Bước 1

- [ ] `git tag -l labmana-base` có tag; `git branch --show-current` là `v1-foundation`.
- [ ] `npm run check:isolation` in "Isolation OK".
- [ ] Gốc repo không còn file LabMana (`GAS/`, `lab-animator.js`, `sw.js`...); không có thư mục `_reference/`.
- [ ] Chưa dán config: hiện banner "Chưa cấu hình Firebase", app không vỡ.
- [ ] Đăng nhập Google được trên điện thoại và máy tính.
- [ ] Firestore có `users/{uid}` với `role: "student"`; đăng nhập lại không đổi `role`.
- [ ] Sau Bước 0b: huy hiệu **admin**, có mục **Quản trị**; tài khoản khác không vào được `#/admin`.
- [ ] Không có thanh nào dính đáy màn hình ở 375px; PC ≥1024px có sidebar bên trái.
- [ ] DevTools → Application: mọi key localStorage của LabBook đều bắt đầu bằng `labbook_`.
- [ ] Workflow Pages chạy xanh, bản deploy không chứa `docs/` và `tests/`, app mở được ở `/LabBook/`.
