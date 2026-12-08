// === 1. PRIORITY TAP HANDLER (REGISTERED BEFORE FIREBASE SDK) ===
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.stopImmediatePropagation();

  const rawData = event.notification.data || {};
  const fcmData = rawData.FCM_MSG?.data || rawData;
  const fcmLink =
    rawData.FCM_MSG?.fcmOptions?.link ||
    rawData.fcmOptions?.link ||
    fcmData.url ||
    '/';

  const destinationUrl = new URL(fcmLink, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
          const focusedClient = await client.focus();
          if (focusedClient && 'navigate' in focusedClient) {
            return focusedClient.navigate(destinationUrl);
          }
          client.postMessage({ data: fcmData });
          return focusedClient;
        }
      }

      if (clients.openWindow) {
        return clients.openWindow(destinationUrl);
      }
    })
  );
});

importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

// === OFFICIAL FIREBASE CONFIGURATION ===
const firebaseConfig = {
  apiKey: "AIzaSyDRtXAjd-2KpZOlQL-bWrGoz6S3HuK4jDI",
  authDomain: "ledger-planner-38ab7.firebaseapp.com",
  projectId: "ledger-planner-38ab7",
  storageBucket: "ledger-planner-38ab7.firebasestorage.app",
  messagingSenderId: "624261529539",
  appId: "1:624261529539:web:80aec4cca266a3a6008776"
};

// Initialize Firebase inside the master background helper
firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// === OFFLINE ENGINE CACHE CONFIGURATION ===
const CACHE_NAME = 'ledger-planner-vault-v3';

const urlsToCache = [
  '/',
  '/index.html',
  '/app-icon.png',
  '/login-logo.png',
  '/manifest.json'
];

// 2. INSTALL & PRE-CACHE CORE ASSETS
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(urlsToCache);
    })
  );
  self.skipWaiting();
});

// 3. CLEAN UP RETIRED CACHES & CLAIM CONTROL
self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (!cacheWhitelist.includes(cacheName)) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// 4. OFFLINE FETCH ROUTER (PROTECTED AGAINST POST & API CACHING)
self.addEventListener('fetch', (event) => {
  // Only intercept requests originating from this app
  if (!event.request.url.startsWith(self.location.origin)) return;

  // Never intercept or cache non-GET requests (e.g. POST AI briefings) or API routes
  if (event.request.method !== 'GET' || event.request.url.includes('/api/')) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return networkResponse;
      });
    })
  );
});

// 5. BACKGROUND MESSAGE RECEIVER (DUPLICATE-PROTECTED)
messaging.onBackgroundMessage((payload) => {
  // If the browser already rendered a visual notification payload, do not display a duplicate
  if (payload.notification && payload.notification.title) {
    return;
  }

  const notificationTitle = payload.data?.title || 'Ledger Planner';
  const notificationBody = payload.data?.body || 'You have a new update in your financial vault.';
  const notificationTag = payload.data?.tag || payload.data?.billId || 'ledger-planner-alert';

  const notificationOptions = {
    body: notificationBody,
    icon: payload.data?.icon || '/login-logo.png',
    badge: '/login-logo.png',
    data: payload.data || {},
    tag: notificationTag,
    renotify: false
  };

  return self.registration.showNotification(notificationTitle, notificationOptions);
});
