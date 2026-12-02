"use client";

import { useEffect } from "react";

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${BASE_PATH}/sw.js`).catch(() => {
        // Silent fail if service worker registration is blocked
      });
    }
  }, []);

  return null;
}
