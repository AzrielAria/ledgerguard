"use client";

import { AlertTriangle, Download, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { useT } from "@/lib/copy";
import { cn } from "@/lib/utils";

export function SandboxResetDialog() {
  const t = useT();
  const { resetDialogOpen, setResetDialogOpen, resetSandbox, resetting } =
    useLedger();
  const [mode, setMode] = useState<"sample" | "empty">("sample");
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!resetDialogOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setResetDialogOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [resetDialogOpen, setResetDialogOpen]);

  if (!resetDialogOpen) return null;

  async function handleConfirm() {
    const ok = await resetSandbox(mode);
    if (ok) {
      setResetDialogOpen(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) setResetDialogOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lg-reset-dialog-title"
        className="w-full max-w-md rounded-lg border lg-border bg-surface p-6 shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-5 w-5 shrink-0 text-warn"
              aria-hidden="true"
            />
            <h2
              id="lg-reset-dialog-title"
              className="text-base font-semibold text-ink"
            >
              {t("resetDialogTitle")}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => setResetDialogOpen(false)}
            aria-label={t("close")}
            className="touch-target inline-flex items-center justify-center rounded text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-sm text-muted">{t("resetDialogBody")}</p>

        <fieldset className="mt-4 space-y-2">
          <legend className="sr-only">{t("resetDialogTitle")}</legend>
          {(
            [
              {
                id: "sample" as const,
                title: t("resetModeSample"),
                desc: t("resetModeSampleDesc"),
              },
              {
                id: "empty" as const,
                title: t("resetModeEmpty"),
                desc: t("resetModeEmptyDesc"),
              },
            ] as const
          ).map((option) => (
            <label
              key={option.id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded border p-3",
                mode === option.id
                  ? "border-primary bg-primary-soft"
                  : "lg-border bg-surface hover:border-line-strong"
              )}
            >
              <input
                type="radio"
                name="sandbox-reset-mode"
                value={option.id}
                checked={mode === option.id}
                onChange={() => setMode(option.id)}
                className="mt-1 accent-primary"
              />
              <div>
                <p className="text-sm font-medium text-ink">{option.title}</p>
                <p className="mt-0.5 text-xs text-muted">{option.desc}</p>
              </div>
            </label>
          ))}
        </fieldset>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t lg-border pt-4">
          <button
            type="button"
            onClick={() => setResetDialogOpen(false)}
            className="lg-transition touch-target rounded border lg-border bg-surface px-4 text-sm font-medium text-ink hover:border-line-strong"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleConfirm()}
            className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{resetting ? t("resettingBtn") : t("resetConfirmBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SandboxExportLinks({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const baseClass = compact
    ? "lg-transition touch-target flex w-full items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-subtle"
    : "lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary";

  return (
    <>
      <a
        href="/api/v1/sandbox/export?format=json"
        download="ledgerguard-audit-log.json"
        className={baseClass}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t("sandboxExportJson")}</span>
      </a>
      <a
        href="/api/v1/sandbox/export?format=csv"
        download="ledgerguard-audit-log.csv"
        className={baseClass}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t("sandboxExportCsv")}</span>
      </a>
    </>
  );
}
