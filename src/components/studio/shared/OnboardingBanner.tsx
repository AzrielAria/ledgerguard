"use client";

import { Database, Sparkles, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { useT } from "@/lib/copy";

const STORAGE_KEY = "lg_onboarding_dismissed_v1";
const listeners = new Set<() => void>();

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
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

function dismissOnboarding() {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // ignore blocked storage
  }
  listeners.forEach((cb) => cb());
}

export function OnboardingBanner() {
  const t = useT();
  const { snapshot, resetting, resetSandbox } = useLedger();
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);

  if (dismissed) return null;

  const isEmpty = (snapshot?.invariants.totalTransactions ?? 1) === 0;

  return (
    <section
      aria-label={t("onboardingTitle")}
      className="border-b lg-border bg-surface px-4 py-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <Sparkles
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <div>
            <p className="text-xs font-semibold text-ink">
              {t("onboardingTitle")}
            </p>
            <ol className="mt-1 flex flex-col gap-1 text-xs text-muted sm:flex-row sm:flex-wrap sm:gap-x-5 sm:gap-y-1">
              <li>{t("onboardingStep1")}</li>
              <li>{t("onboardingStep2")}</li>
              <li>{t("onboardingStep3")}</li>
            </ol>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isEmpty ? (
            <button
              type="button"
              disabled={resetting}
              onClick={() => void resetSandbox("sample")}
              className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-3 text-xs font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("loadSample")}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={dismissOnboarding}
            aria-label={t("onboardingDismiss")}
            className="lg-transition touch-target inline-flex items-center gap-1 rounded border lg-border px-2.5 text-xs font-medium text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("onboardingDismiss")}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
