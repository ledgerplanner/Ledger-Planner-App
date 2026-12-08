import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { 
  initializeFirestore, 
  getFirestore,
  persistentLocalCache, 
  persistentMultipleTabManager 
} from "firebase/firestore";
import { getMessaging, isSupported } from "firebase/messaging";

const firebaseConfig = {
  apiKey: "AIzaSyDRtXAjd-2KpZOlQL-bWrGoz6S3HuK4jDI",
  authDomain: "ledger-planner-38ab7.firebaseapp.com",
  projectId: "ledger-planner-38ab7",
  storageBucket: "ledger-planner-38ab7.firebasestorage.app",
  messagingSenderId: "624261529539",
  appId: "1:624261529539:web:80aec4cca266a3a6008776"
};

// 1. Safe Singleton Core Startup (Prevents Duplicate App Initialization Errors)
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// 2. Authentication System
const auth = getAuth(app);

// 3. Multi-Tab Offline Database With Automatic Private-Browser Fallback
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch (error) {
  db = getFirestore(app);
}

// 4. Reliable Live Alert Bridge (Waits for Browser Support Check & Protects Private Windows)
let messaging = null;
const messagingReady = typeof window !== "undefined"
  ? isSupported()
      .then((supported) => {
        if (supported) {
          messaging = getMessaging(app);
          return messaging;
        }
        return null;
      })
      .catch(() => {
        messaging = null;
        return null;
      })
  : Promise.resolve(null);

const getMessagingInstance = () => messagingReady;

// 5. Official Public VAPID Key Export
const VAPID_KEY = "BDubfUXfP5DhFRpZ5ZwQp0o88f2avvtfu0rfFr9ySjHgTZmQ4gsr0GWzE-cJQxgbwq93GlgcCc5ip6KksvngmXY";

export { auth, db, messaging, getMessagingInstance, VAPID_KEY };
