import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

import App from "./App";

const rootElement = document.getElementById("root");

if (rootElement) {
  const root = createRoot(rootElement);

  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// === MASTER PWA OFFLINE ENGINE & FCM PUSH BRIDGE ===
if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/firebase-messaging-sw.js")
      .then((registration) => {
        // Check for new versions every hour while the app stays open
        const updateInterval = setInterval(() => {
          registration.update().catch(() => {});
        }, 60 * 60 * 1000);

        // Also check whenever the user returns to the Ledger Planner tab/app
        const handleVisibilityChange = () => {
          if (document.visibilityState === "visible") {
            registration.update().catch(() => {});
          }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);

        window.addEventListener("beforeunload", () => {
          clearInterval(updateInterval);
          document.removeEventListener("visibilitychange", handleVisibilityChange);
        });

        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                console.log("[Service Worker] New Ledger Planner version detected.");
              }
            });
          }
        });
      })
      .catch((error) => {
        console.error("[Service Worker] Master registration failed:", error);
      });
  });

  // Smoothly adopt updated background alert worker once activated
  let isRefreshingWorker = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!isRefreshingWorker) {
      isRefreshingWorker = true;
    }
  });
}
