"use client";

import { useSyncExternalStore } from "react";

export type ActivityKind = "transfer" | "webhook" | "sandbox";

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  timestampIso: string;
  titleKey: string;
  summary: string;
  href?: string;
  statusTone: "ok" | "warn" | "error";
}

const STORAGE_KEY = "lg_activity_history_v1";
const listeners = new Set<() => void>();
const EMPTY_LIST: ActivityItem[] = [];
let cachedRaw: string | null = null;
let cachedParsed: ActivityItem[] = EMPTY_LIST;

function readHistory(): ActivityItem[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_LIST;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    cachedParsed = Array.isArray(parsed)
      ? (parsed as ActivityItem[]).slice(0, 40)
      : EMPTY_LIST;
    return cachedParsed;
  } catch {
    return EMPTY_LIST;
  }
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function recordActivity(
  entry: Omit<ActivityItem, "id" | "timestampIso">
): void {
  const now = new Date();
  const item: ActivityItem = {
    ...entry,
    id: `${now.getTime()}-${Math.random().toString(16).slice(2, 7)}`,
    timestampIso: now.toISOString(),
  };

  try {
    const current = readHistory();
    const next = [item, ...current].slice(0, 40);
    const serialized = JSON.stringify(next);
    cachedRaw = serialized;
    cachedParsed = next;
    window.sessionStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors in restricted environments
  }
  emit();
}

export function clearActivityHistory(): void {
  try {
    cachedRaw = null;
    cachedParsed = EMPTY_LIST;
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  emit();
}

export function useActivityLog(): {
  items: ActivityItem[];
  record: typeof recordActivity;
  clear: typeof clearActivityHistory;
} {
  const items = useSyncExternalStore<ActivityItem[]>(
    subscribe,
    readHistory,
    () => EMPTY_LIST
  );

  return {
    items,
    record: recordActivity,
    clear: clearActivityHistory,
  };
}
