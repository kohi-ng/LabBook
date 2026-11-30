import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { COLLECTIONS } from "../config/constants.js";
import { db } from "../core/firebase.js";
import { getState } from "../core/auth.js";
import { validateUnit } from "../schema/validator.js";
import { firestoreError, requireAdmin, requireFirestore } from "./firestore-errors.js";
import { invalidateCatalogCache, removeUnitFromCatalog, syncUnitToCatalog } from "./catalog.js";

const unitCache = new Map();

function timestampMillis(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "string" || value instanceof Date) {
    const millis = new Date(value).getTime();
    return Number.isFinite(millis) ? millis : 0;
  }
  return 0;
}

function unitRef(unitId) {
  return doc(db, COLLECTIONS.units, unitId);
}

export function invalidateUnitCache(unitId) {
  if (unitId) {
    unitCache.delete(unitId);
  } else {
    unitCache.clear();
  }
}

export async function getUnit(unitId, { forceRefresh = false } = {}) {
  if (unitCache.has(unitId) && !forceRefresh) return unitCache.get(unitId);
  requireFirestore(db);
  try {
    const ref = unitRef(unitId);
    const snapshot = forceRefresh ? await getDocFromServer(ref) : await getDoc(ref);
    if (!snapshot.exists()) {
      unitCache.delete(unitId);
      return null;
    }
    const unit = { ...snapshot.data(), id: snapshot.id };
    unitCache.set(unitId, unit);
    return unit;
  } catch (error) {
    throw firestoreError(error, "Không thể tải bài học", `Bài ${unitId}`);
  }
}

export async function listAllUnitsForAdmin() {
  requireAdmin(getState().isAdmin);
  requireFirestore(db);
  try {
    const snapshot = await getDocs(collection(db, COLLECTIONS.units));
    return snapshot.docs.map(item => {
      const data = item.data();
      return {
        id: item.id,
        code: data.code || "",
        title: data.title || "",
        status: data.status || "draft",
        mode: data.mode || "",
        subject: data.subject || null,
        chapter: data.chapter || null,
        sectionCount: Array.isArray(data.sections) ? data.sections.length : 0,
        updatedAt: data.updatedAt || null
      };
    }).sort((a, b) => timestampMillis(b.updatedAt) - timestampMillis(a.updatedAt));
  } catch (error) {
    throw firestoreError(error, "Không thể tải danh sách bài học", "Danh sách bài học");
  }
}

function validationError(result) {
  const details = result.errors
    .map(item => `${item.path}: ${item.message}`)
    .join("\n");
  return new Error(`Không thể lưu unit vì dữ liệu chưa hợp lệ:\n${details}`);
}

function newVersionId() {
  const randomPart = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  return `${Date.now()}-${randomPart}`;
}

export async function saveUnit(rawUnit, actorUser) {
  const validation = validateUnit(rawUnit);
  if (!validation.ok) throw validationError(validation);
  requireAdmin(getState().isAdmin);
  requireFirestore(db);

  const normalized = validation.normalized;
  const ref = unitRef(normalized.id);
  const versionRef = doc(db, COLLECTIONS.units, normalized.id, "versions", newVersionId());
  const actorId = actorUser?.uid ?? null;
  let previousData = null;

  try {
    previousData = await runTransaction(db, async transaction => {
      const previous = await transaction.get(ref);
      const oldData = previous.exists() ? previous.data() : null;
      if (previous.exists()) {
        transaction.set(versionRef, {
          archivedAt: serverTimestamp(),
          archivedBy: actorId,
          snapshot: oldData
        });
      }
      transaction.set(ref, {
        ...normalized,
        updatedAt: serverTimestamp(),
        updatedBy: actorId
      });
      return oldData;
    });
    invalidateUnitCache(normalized.id);

    if (previousData?.subject?.id &&
        (previousData.subject.id !== normalized.subject.id ||
         previousData.chapter?.id !== normalized.chapter.id)) {
      await removeUnitFromCatalog(normalized.id, previousData.subject.id);
    }

    await syncUnitToCatalog(normalized);
    invalidateCatalogCache();
    return {
      unit: normalized,
      warnings: validation.warnings,
      bytes: validation.bytes,
      versioned: Boolean(previousData)
    };
  } catch (error) {
    throw firestoreError(error, "Không thể lưu bài học", `Bài ${normalized.id}`);
  }
}

export async function deleteUnit(unitId) {
  requireAdmin(getState().isAdmin);
  requireFirestore(db);
  try {
    const previous = await getUnit(unitId, { forceRefresh: true });
    await deleteDoc(unitRef(unitId));
    invalidateUnitCache(unitId);
    if (previous?.subject?.id) {
      await removeUnitFromCatalog(unitId, previous.subject.id);
    } else {
      await removeUnitFromCatalog(unitId);
    }
    invalidateCatalogCache();
  } catch (error) {
    throw firestoreError(error, "Không thể xóa bài học", `Bài ${unitId}`);
  }
}
