import {
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db, provider, initializationError } from "./firebase.js";
import { isConfigured } from "../config/firebase-config.js";
import { COLLECTIONS, ROLES } from "../config/constants.js";

let state = {
  status: "loading",
  user: null,
  isAdmin: false,
  aiEnabled: false,
  role: null,
  error: null
};

const listeners = new Set();
let initialized = false;

function setState(next) {
  state = { ...state, ...next };
  for (const listener of listeners) listener(getState());
}

export function getState() {
  return state;
}

export function canUseAI() {
  return state.status === "signed_in" && (state.isAdmin || state.aiEnabled === true);
}

export function subscribe(fn) {
  listeners.add(fn);
  fn(getState());
  return () => listeners.delete(fn);
}

function publicUser(user) {
  return user ? {
    uid: user.uid,
    email: user.email || "",
    displayName: user.displayName || "",
    photoURL: user.photoURL || ""
  } : null;
}

async function ensureUserProfile(user) {
  try {
    const ref = doc(db, COLLECTIONS.users, user.uid);
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) {
      await setDoc(ref, {
        email: user.email || "",
        displayName: user.displayName || "",
        photoURL: user.photoURL || "",
        role: ROLES.STUDENT,
        aiEnabled: false,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp()
      });
      return { aiEnabled: false };
    }
    const existingData = snapshot.data() || {};
    await updateDoc(ref, {
      displayName: user.displayName || "",
      photoURL: user.photoURL || "",
      lastLoginAt: serverTimestamp()
    });
    return { aiEnabled: existingData.aiEnabled === true };
  } catch (error) {
    console.warn("Không cập nhật được hồ sơ người dùng.", error);
    return { aiEnabled: false };
  }
}

async function checkAdmin(uid) {
  try {
    const snapshot = await getDoc(doc(db, COLLECTIONS.admins, uid));
    return snapshot.exists();
  } catch (error) {
    if (error?.code !== "permission-denied") {
      console.warn("Không kiểm tra được quyền quản trị.", error);
    }
    return false;
  }
}

function authErrorMessage(error) {
  if (error?.code === "auth/unauthorized-domain") {
    return "Tên miền này chưa được thêm vào Authorized domains trong Firebase.";
  }
  if (error?.code === "auth/popup-closed-by-user" ||
      error?.code === "auth/cancelled-popup-request") {
    return null;
  }
  return `Không thể đăng nhập bằng Google${error?.code ? ` (${error.code})` : ""}.`;
}

export async function signInWithGoogle() {
  if (!isConfigured || !auth) {
    setState({ status: "not_configured", error: null });
    return;
  }
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (error?.code === "auth/popup-blocked" ||
        error?.code === "auth/operation-not-supported-in-this-environment") {
      try {
        await signInWithRedirect(auth, provider);
      } catch (redirectError) {
        const message = authErrorMessage(redirectError);
        if (message) setState({ status: "error", error: message });
      }
      return;
    }
    const message = authErrorMessage(error);
    if (message) setState({ status: "error", error: message });
  }
}

export async function signOutUser() {
  if (!auth) {
    setState({
      status: "signed_out",
      user: null,
      isAdmin: false,
      aiEnabled: false,
      role: null,
      error: null
    });
    return;
  }
  try {
    await signOut(auth);
  } catch (error) {
    setState({
      status: "error",
      error: `Không thể đăng xuất${error?.code ? ` (${error.code})` : ""}.`
    });
    return;
  }
  setState({
    status: "signed_out",
    user: null,
    isAdmin: false,
    aiEnabled: false,
    role: null,
    error: null
  });
}

export async function initAuth() {
  if (initialized) return;
  initialized = true;
  if (!isConfigured || !auth || !db) {
    if (!isConfigured) {
      setState({ status: "not_configured", user: null, isAdmin: false, aiEnabled: false, role: null, error: null });
    } else {
      setState({
        status: "error",
        user: null,
        isAdmin: false,
        aiEnabled: false,
        role: null,
        error: initializationError
          ? `Không thể khởi tạo Firebase (${initializationError.code || initializationError.message}).`
          : "Không thể khởi tạo Firebase."
      });
    }
    return;
  }

  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch (error) {
    console.warn("Không lưu được phiên đăng nhập.", error);
  }

  try {
    await getRedirectResult(auth);
  } catch (error) {
    const message = authErrorMessage(error);
    if (message) setState({ status: "error", error: message });
  }

  onAuthStateChanged(auth, async user => {
    if (!user) {
      setState({
        status: "signed_out",
        user: null,
        isAdmin: false,
        aiEnabled: false,
        role: null,
        error: null
      });
      return;
    }
    const [profile, isAdmin] = await Promise.all([
      ensureUserProfile(user),
      checkAdmin(user.uid)
    ]);
    setState({
      status: "signed_in",
      user: publicUser(user),
      isAdmin,
      aiEnabled: isAdmin ? true : Boolean(profile?.aiEnabled),
      role: isAdmin ? ROLES.ADMIN : ROLES.STUDENT,
      error: null
    });
  }, error => {
    setState({
      status: "error",
      user: null,
      isAdmin: false,
      aiEnabled: false,
      role: null,
      error: authErrorMessage(error) || "Không thể theo dõi trạng thái đăng nhập."
    });
  });
}
