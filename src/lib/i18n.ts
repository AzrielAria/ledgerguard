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

function subscribeReducedMotion(callback: () => void) {
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
}

export function getLocaleTag(lang: Lang): string {
  return lang === "id" ? "id-ID" : "en-US";
}

export function formatMoneyMinor(minorUnits: number, lang: Lang): string {
  const negative = minorUnits < 0;
  const absDollars = Math.abs(minorUnits) / 100;
  const formatted = new Intl.NumberFormat(getLocaleTag(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absDollars);
  return `${negative ? "-" : ""}$${formatted}`;
}

export function formatSignedMoneyMinor(minorUnits: number, lang: Lang): string {
  if (minorUnits === 0) return formatMoneyMinor(0, lang);
  const sign = minorUnits > 0 ? "+" : "-";
  const absDollars = Math.abs(minorUnits) / 100;
  const formatted = new Intl.NumberFormat(getLocaleTag(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absDollars);
  return `${sign}$${formatted}`;
}

export function formatNumber(value: number, lang: Lang): string {
  return new Intl.NumberFormat(getLocaleTag(lang)).format(value);
}

export function formatLatencyMs(ms: number, lang: Lang): string {
  const formatted = new Intl.NumberFormat(getLocaleTag(lang), {
    minimumFractionDigits: ms < 10 ? 2 : 1,
    maximumFractionDigits: ms < 10 ? 2 : 1,
  }).format(ms);
  return `${formatted} ms`;
}

export function formatTimestamp(isoOrMs: string | number, lang: Lang): string {
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatTimeShort(isoOrMs: string | number, lang: Lang): string {
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}
