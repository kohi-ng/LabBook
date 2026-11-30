import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { COLLECTIONS } from "../config/constants.js";
import { db } from "../core/firebase.js";
import { getState } from "../core/auth.js";
import { firestoreError, requireAdmin, requireFirestore } from "./firestore-errors.js";

let catalogCache = null;

function compareOrderTitle(a, b) {
  const orderDifference = (a.order ?? 0) - (b.order ?? 0);
  return orderDifference || String(a.title ?? "").localeCompare(String(b.title ?? ""), "vi");
}

function sortCatalog(catalog) {
  catalog.sort(compareOrderTitle);
  for (const subject of catalog) {
    if (!Array.isArray(subject.chapters)) subject.chapters = [];
    subject.chapters.sort(compareOrderTitle);
    for (const chapter of subject.chapters) {
      if (!Array.isArray(chapter.units)) chapter.units = [];
      chapter.units.sort(compareOrderTitle);
    }
  }
  return catalog;
}

function snapshotCatalog(snapshot) {
  return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
}

export function invalidateCatalogCache() {
  catalogCache = null;
}

export async function listCatalog({ forceRefresh = false } = {}) {
  if (catalogCache && !forceRefresh) return sortCatalog(catalogCache);
  requireFirestore(db);
  try {
    const ref = collection(db, COLLECTIONS.catalog);
    const snapshot = forceRefresh ? await getDocsFromServer(ref) : await getDocs(ref);
    catalogCache = sortCatalog(snapshotCatalog(snapshot));
    return catalogCache;
  } catch (error) {
    throw firestoreError(error, "Không thể tải danh mục môn học", "Danh mục");
  }
}

export async function getSubjectCatalog(subjectId) {
  const catalog = await listCatalog();
  return catalog.find(subject => subject.id === subjectId) || null;
}

async function updateCatalogDocument(subjectId, update) {
  const ref = doc(db, COLLECTIONS.catalog, subjectId);
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.exists()
      ? { ...snapshot.data(), id: snapshot.id }
      : null;
    const result = update(current);
    if (!result) {
      transaction.delete(ref);
      return;
    }
    transaction.set(ref, result);
  });
}

export async function removeUnitFromCatalog(unitId, subjectId) {
  requireFirestore(db);
  requireAdmin(getState().isAdmin);
  try {
    let subjectIds;
    if (subjectId) {
      subjectIds = [subjectId];
    } else {
      const catalog = await listCatalog({ forceRefresh: true });
      subjectIds = catalog
        .filter(subject => (subject.chapters || []).some(chapter =>
          (chapter.units || []).some(unit => unit.id === unitId)))
        .map(subject => subject.id);
    }

    for (const id of subjectIds) {
      await updateCatalogDocument(id, current => {
        if (!current) return null;
        const chapters = (current.chapters || [])
          .map(chapter => ({
            ...chapter,
            units: (chapter.units || []).filter(unit => unit.id !== unitId)
          }))
          .filter(chapter => chapter.units.length > 0);
        if (chapters.length === 0) return null;
        return {
          ...current,
          chapters,
          updatedAt: serverTimestamp()
        };
      });
    }
    invalidateCatalogCache();
  } catch (error) {
    throw firestoreError(error, "Không thể gỡ bài khỏi danh mục", `Bài ${unitId}`);
  }
}

export async function syncUnitToCatalog(unit) {
  requireFirestore(db);
  requireAdmin(getState().isAdmin);
  if (!unit || typeof unit.id !== "string") {
    throw new Error("Không thể đồng bộ danh mục: unit thiếu mã bài hợp lệ.");
  }
  if (unit.status !== "published") {
    await removeUnitFromCatalog(unit.id);
    return null;
  }
  if (!unit.subject?.id || !unit.chapter?.id) {
    throw new Error("Không thể đồng bộ danh mục: unit thiếu môn học hoặc chương hợp lệ.");
  }

  try {
    const existing = await listCatalog({ forceRefresh: true });
    for (const subject of existing) {
      if (subject.id !== unit.subject.id &&
          subject.chapters?.some(chapter => chapter.units?.some(item => item.id === unit.id))) {
        await removeUnitFromCatalog(unit.id, subject.id);
      }
    }

    const subjectId = unit.subject.id;
    const chapterId = unit.chapter.id;
    const updatedAt = new Date().toISOString();
    const unitMetadata = {
      id: unit.id,
      code: unit.code,
      title: unit.title,
      mode: unit.mode,
      summary: unit.summary || "",
      tags: Array.isArray(unit.tags) ? unit.tags : [],
      order: unit.order ?? 0,
      sectionCount: Array.isArray(unit.sections) ? unit.sections.length : 0,
      updatedAt
    };

    await updateCatalogDocument(subjectId, current => {
      const subject = current || {
        id: subjectId,
        title: unit.subject.title,
        order: unit.subject.order ?? 0,
        chapters: []
      };
      const chapters = (subject.chapters || [])
        .map(chapter => ({
          ...chapter,
          units: (chapter.units || []).filter(item => item.id !== unit.id)
        }))
        .filter(chapter => chapter.id !== chapterId || chapter.units.length > 0);
      let target = chapters.find(chapter => chapter.id === chapterId);
      if (!target) {
        target = {
          id: chapterId,
          title: unit.chapter.title,
          order: unit.chapter.order ?? 0,
          units: []
        };
        chapters.push(target);
      } else {
        target.title = unit.chapter.title;
        target.order = unit.chapter.order ?? 0;
      }
      target.units.push(unitMetadata);
      return {
        id: subjectId,
        title: unit.subject.title,
        order: unit.subject.order ?? 0,
        updatedAt: serverTimestamp(),
        chapters: sortCatalog([{ chapters, order: 0, title: "" }])[0].chapters
      };
    });
    invalidateCatalogCache();
    return unitMetadata;
  } catch (error) {
    throw firestoreError(error, "Không thể đồng bộ bài vào danh mục", `Bài ${unit.id}`);
  }
}
