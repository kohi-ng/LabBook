// Hằng cấu hình dùng chung cho toàn LabBook.
export const APP_NAME = "LabBook";
export const STORAGE_PREFIX = "labbook_";
export const IDB_NAME = "labbook-db";
export const FIREBASE_APP_NAME = "labbook";
// Chỉ đặt "labbook_" nếu buộc dùng chung project Firebase với dự án khác.
export const COLLECTION_PREFIX = "";
export const COLLECTIONS = {
  admins: COLLECTION_PREFIX + "admins",
  users: COLLECTION_PREFIX + "users",
  catalog: COLLECTION_PREFIX + "catalog",
  units: COLLECTION_PREFIX + "units",
  appConfig: COLLECTION_PREFIX + "app_config"
};
export const SCHEMA_VERSION = 1;
export const MAX_UNIT_BYTES = 900000;
export const ROLES = { ADMIN: "admin", STUDENT: "student" };
