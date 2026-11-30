import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, isConfigured } from "../config/firebase-config.js";
import { FIREBASE_APP_NAME } from "../config/constants.js";

let app = null;
let auth = null;
let db = null;
let initializationError = null;

if (isConfigured) {
  try {
    app = initializeApp(firebaseConfig, FIREBASE_APP_NAME);
    auth = getAuth(app);
    try {
      db = initializeFirestore(app, {
        ignoreUndefinedProperties: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        })
      });
    } catch (error) {
      console.warn("Không khởi tạo được cache Firestore; dùng cache mặc định.", error);
      db = getFirestore(app);
    }
  } catch (error) {
    initializationError = error;
    console.warn("Không khởi tạo được Firebase.", error);
  }
}

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export { app, auth, db, provider, initializationError };
