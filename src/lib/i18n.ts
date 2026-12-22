"use client";

import { useEffect, useSyncExternalStore } from "react";

export type Lang = "id" | "en";

const STORAGE_KEY = "lang";
const listeners = new Set<() => void>();

function readLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "id" || stored === "en") return stored;
  } catch {
    // storage may be blocked; fall through to browser language
  }
  return window.navigator.language?.toLowerCase().startsWith("id") ? "id" : "en";
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export function setLang(next: Lang) {
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore blocked storage
  }
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

/** Language store shared by every component. Server render always uses "en". */
export function useLang(): readonly [Lang, (next: Lang) => void] {
  const lang = useSyncExternalStore<Lang>(subscribe, readLang, () => "en");

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return [lang, setLang] as const;
}
