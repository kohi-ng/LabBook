import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { COLLECTIONS, ROLES } from "../config/constants.js";
import { db } from "../core/firebase.js";
import { getState } from "../core/auth.js";
import { DEFAULT_MODEL_ID, getModelById } from "../ai/models.js";
import { firestoreError, requireAdmin, requireFirestore } from "./firestore-errors.js";

const AI_CONFIG_DOC_ID = "ai";

const DEFAULT_GLOBAL_AI_CONFIG = {
  enabled: true,
  defaultModel: DEFAULT_MODEL_ID,
  systemInstruction: ""
};

let globalConfigCache = null;

function normalizeGlobalConfig(data) {
  const source = data && typeof data === "object" ? data : {};
  const model = getModelById(source.defaultModel);
  return {
    enabled: source.enabled !== false,
    defaultModel: model.id,
    systemInstruction: typeof source.systemInstruction === "string" ? source.systemInstruction : "",
    updatedAt: source.updatedAt || null,
    updatedBy: source.updatedBy || null
  };
}

function timestampMillis(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "string" || value instanceof Date) {
    const millis = new Date(value).getTime();
    return Number.isFinite(millis) ? millis : 0;
  }
  return 0;
}

export function invalidateAIConfigCache() {
  globalConfigCache = null;
}

export async function getGlobalAIConfig({ forceRefresh = false } = {}) {
  if (globalConfigCache && !forceRefresh) return globalConfigCache;
  if (!db) return { ...DEFAULT_GLOBAL_AI_CONFIG };
  try {
    const ref = doc(db, COLLECTIONS.appConfig, AI_CONFIG_DOC_ID);
    const snapshot = forceRefresh ? await getDocFromServer(ref) : await getDoc(ref);
    globalConfigCache = snapshot.exists()
      ? normalizeGlobalConfig(snapshot.data())
      : { ...DEFAULT_GLOBAL_AI_CONFIG };
    return globalConfigCache;
  } catch (error) {
    if (error?.code === "permission-denied" || error?.code === "not-found") {
      return { ...DEFAULT_GLOBAL_AI_CONFIG };
    }
    throw firestoreError(error, "Không thể tải cấu hình AI toàn cục", "Cấu hình AI");
  }
}

export async function saveGlobalAIConfig(config, actorUser) {
  requireFirestore(db);
  requireAdmin(getState().isAdmin);
  const normalized = normalizeGlobalConfig(config);
  try {
    const ref = doc(db, COLLECTIONS.appConfig, AI_CONFIG_DOC_ID);
    await setDoc(ref, {
      enabled: normalized.enabled,
      defaultModel: normalized.defaultModel,
      systemInstruction: normalized.systemInstruction.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: actorUser?.uid || null
    }, { merge: true });
    globalConfigCache = {
      ...normalized,
      systemInstruction: normalized.systemInstruction.trim()
    };
    return globalConfigCache;
  } catch (error) {
    throw firestoreError(error, "Không thể lưu cấu hình AI toàn cục", "Cấu hình AI");
  }
}

export async function listUsersForAIAdmin() {
  requireFirestore(db);
  requireAdmin(getState().isAdmin);
  try {
    const usersSnapshot = await getDocs(collection(db, COLLECTIONS.users));
    const adminIds = new Set();
    const currentUid = getState().user?.uid;
    if (currentUid) adminIds.add(currentUid);

    try {
      const adminsSnapshot = await getDocs(collection(db, COLLECTIONS.admins));
      for (const item of adminsSnapshot.docs) adminIds.add(item.id);
    } catch {
      // Nếu firestore.rules chưa publish quyền đọc admins collection, vẫn giữ admin hiện tại.
    }

    return usersSnapshot.docs.map(item => {
      const data = item.data() || {};
      const isAdmin = adminIds.has(item.id) || data.role === ROLES.ADMIN;
      return {
        uid: item.id,
        displayName: data.displayName || "",
        email: data.email || "",
        photoURL: data.photoURL || "",
        role: isAdmin ? ROLES.ADMIN : ROLES.STUDENT,
        isAdmin,
        aiEnabled: isAdmin ? true : data.aiEnabled === true,
        aiNote: typeof data.aiNote === "string" ? data.aiNote : "",
        lastLoginAt: data.lastLoginAt || null,
        createdAt: data.createdAt || null
      };
    }).sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      return timestampMillis(b.lastLoginAt) - timestampMillis(a.lastLoginAt);
    });
  } catch (error) {
    throw firestoreError(error, "Không thể tải danh sách tài khoản", "Danh sách tài khoản");
  }
}

export async function setUserAIAccess(uid, { aiEnabled, aiNote } = {}) {
  requireFirestore(db);
  requireAdmin(getState().isAdmin);
  if (!uid || typeof uid !== "string") {
    throw new Error("Thiếu mã tài khoản hợp lệ.");
  }
  const payload = {
    aiEnabled: Boolean(aiEnabled),
    aiUpdatedAt: serverTimestamp()
  };
  if (typeof aiNote === "string") {
    payload.aiNote = aiNote.trim();
  }
  try {
    await updateDoc(doc(db, COLLECTIONS.users, uid), payload);
    return { uid, aiEnabled: Boolean(aiEnabled), aiNote: payload.aiNote };
  } catch (error) {
    throw firestoreError(error, "Không thể cập nhật quyền AI của tài khoản", `Tài khoản ${uid}`);
  }
}
