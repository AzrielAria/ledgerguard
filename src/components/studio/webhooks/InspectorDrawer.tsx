"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { formatLatencyMs, formatTimestamp, useLang } from "@/lib/i18n";
import type { WebhookEvent } from "@/server/domain/ledger.types";
import type { SignatureVerificationResult } from "@/server/webhooks/hmac";

interface InspectorDrawerProps {
  event: WebhookEvent;
  onClose: () => void;
  onReplay: (eventId: string) => Promise<void>;
  replaying: boolean;
  onRestoreFocus?: () => void;
}

function parseHeaderParts(header: string): {
  t: string | null;
  v1: string | null;
} {
  let t: string | null = null;
  let v1: string | null = null;
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === "t") t = v;
    if (k === "v1") v1 = v;
  }
  return { t, v1 };
}

function mutateOneChar(payload: string): {
  mutated: string;
  index: number;
} {
  const amountMatch = /"amountMinor":(\d+)/.exec(payload);
  if (amountMatch && amountMatch.index !== undefined) {
    const numStart = amountMatch.index + '"amountMinor":'.length;
    const digit = payload[numStart] ?? "1";
    const nextDigit = digit === "9" ? "8" : String(Number(digit) + 1);
    return {
      mutated:
        payload.slice(0, numStart) + nextDigit + payload.slice(numStart + 1),
      index: numStart,
    };
  }
  const idx = Math.min(payload.length - 1, 10);
  const replacement = payload[idx] === "X" ? "Y" : "X";
  return {
    mutated: payload.slice(0, idx) + replacement + payload.slice(idx + 1),
    index: idx,
  };
}

export function InspectorDrawer({
  event,
  onClose,
  onReplay,
  replaying,
  onRestoreFocus,
}: InspectorDrawerProps) {
  const t = useT();
  const [lang] = useLang();
  const closeRef = useRef<HTMLButtonElement>(null);

  const [activePayload, setActivePayload] = useState(event.payloadJson);
  const [activeHeader, setActiveHeader] = useState(event.signatureHeader);
  const [mutatedIndex, setMutatedIndex] = useState<number | null>(null);
  const [verdict, setVerdict] = useState<SignatureVerificationResult | null>(
    null
  );
  const [verifying, setVerifying] = useState(false);

  const runVerify = useCallback(async (payload: string, header: string) => {
    setVerifying(true);
    try {
      const res = await fetch("/api/v1/webhooks/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload,
          signatureHeader: header,
          toleranceSeconds: 300,
        }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: SignatureVerificationResult };
      if (json.data) setVerdict(json.data);
    } finally {
      setVerifying(false);
    }
  }, []);

  // Verify initial untampered signature on mount (async effect callback)
  useEffect(() => {
    let active = true;
    async function verifyInitial() {
      try {
        const res = await fetch("/api/v1/webhooks/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payload: event.payloadJson,
            signatureHeader: event.signatureHeader,
            toleranceSeconds: 300,
          }),
        });
        if (!active || !res.ok) return;
        const json = (await res.json()) as {
          data?: SignatureVerificationResult;
        };
        if (active && json.data) setVerdict(json.data);
      } catch {
        // ignore network errors on passive mount check
      }
    }
    void verifyInitial();
    return () => {
      active = false;
    };
  }, [event.payloadJson, event.signatureHeader]);

  // Focus management & Escape-key close with focus restoration
  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      onRestoreFocus?.();
    };
  }, [onClose, onRestoreFocus]);

  function handleMutateOneChar() {
    const { mutated, index } = mutateOneChar(event.payloadJson);
    setActivePayload(mutated);
    setActiveHeader(event.signatureHeader);
    setMutatedIndex(index);
    void runVerify(mutated, event.signatureHeader);
  }

  function handleSimulateExpired() {
    const parsed = parseHeaderParts(event.signatureHeader);
    const oldTs = Math.max(1, (Number(parsed.t) || 1_760_000_000) - 600);
    const expiredHeader = `t=${oldTs},v1=${parsed.v1 ?? ""}`;
    setActivePayload(event.payloadJson);
    setActiveHeader(expiredHeader);
    setMutatedIndex(null);
    void runVerify(event.payloadJson, expiredHeader);
  }

  function handleRestore() {
    setActivePayload(event.payloadJson);
    setActiveHeader(event.signatureHeader);
    setMutatedIndex(null);
    void runVerify(event.payloadJson, event.signatureHeader);
  }

  const parsedParts = parseHeaderParts(activeHeader);
  const verdictReason =
    verdict?.errorCode === "expired"
      ? t("microStaleSignature")
      : (verdict?.reason ?? "");

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/35"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="lg-inspector-drawer-title"
        className="flex h-full w-full max-w-xl flex-col border-l lg-border bg-surface shadow-xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b lg-border px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                id="lg-inspector-drawer-title"
                className="text-base font-semibold text-ink"
              >
                {t("inspectorTitle")}
              </h2>
              <StatusBadge kind={event.status} compact />
            </div>
            <p className="mt-0.5 truncate font-mono text-xs text-muted">
              {event.id} · {t("whReceiverBadge")}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="touch-target inline-flex items-center justify-center rounded text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border lg-border bg-ground px-3.5 py-2.5">
            <Link
              href={`/studio/transactions/${event.transactionId}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {t("resultViewTrace")} ({event.transactionId.slice(0, 8)}…)
            </Link>

            {event.status === "dead_letter" ? (
              <button
                type="button"
                disabled={replaying}
                onClick={() => void onReplay(event.id)}
                className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-3 text-xs font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${replaying ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {replaying ? t("whReplayingBtn") : t("whReplayBtn")}
                </span>
              </button>
            ) : null}
          </div>

          {/* Signature Anatomy (t=, v1=, age vs 300s window) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                {t("inspectorAnatomy")}
              </h3>
              <span className="inline-flex items-center gap-1 text-xs text-muted">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {event.isSandboxSecret
                    ? t("sandboxBarSecret")
                    : t("sandboxBarEnvSecret")}
                </span>
              </span>
            </div>

            <dl className="grid gap-2.5 rounded-lg border lg-border bg-ground p-3.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-muted">{t("inspectorTimestamp")}</dt>
                <dd className="tabular-money mt-0.5 font-mono font-medium text-ink">
                  {parsedParts.t ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t("inspectorAge")}</dt>
                <dd className="tabular-money mt-0.5 font-mono font-medium text-ink">
                  {verdict?.ageSeconds !== null &&
                  verdict?.ageSeconds !== undefined
                    ? t("inspectorAgeValue", {
                        age: verdict.ageSeconds,
                        limit: verdict.toleranceSeconds,
                      })
                    : "≤ 300s"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted">{t("inspectorDigest")}</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">
                  {parsedParts.v1 ?? "—"}
                </dd>
              </div>
            </dl>

            {/* Live Verification Verdict */}
            {verdict ? (
              <div
                role="status"
                className={
                  verdict.valid
                    ? "flex items-start gap-2.5 rounded border border-credit/40 bg-credit-soft p-3 text-xs"
                    : "flex items-start gap-2.5 rounded border border-debit/40 bg-debit-soft p-3 text-xs"
                }
              >
                {verdict.valid ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-credit"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-debit"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <p
                    className={
                      verdict.valid
                        ? "font-semibold text-credit"
                        : "font-semibold text-debit"
                    }
                  >
                    {verdict.valid
                      ? t("verifierValidTitle")
                      : t("verifierInvalidTitle")}
                  </p>
                  <p className="mt-0.5 text-ink">{verdictReason}</p>
                </div>
              </div>
            ) : null}
          </section>

          {/* Interactive Mutate 1 Character Test (plan §5.7) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                {t("inspectorPayload")}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleMutateOneChar}
                  className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border border-debit/40 bg-debit-soft px-2.5 text-xs font-medium text-debit hover:border-debit"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("inspectorMutateBtn")}</span>
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleSimulateExpired}
                  className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border border-warn/40 bg-warn-soft px-2.5 text-xs font-medium text-warn hover:border-warn"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("inspectorExpireBtn")}</span>
                </button>
                {mutatedIndex !== null || activeHeader !== event.signatureHeader ? (
                  <button
                    type="button"
                    onClick={handleRestore}
                    className="lg-transition min-h-[36px] inline-flex items-center gap-1 rounded border lg-border bg-surface px-2.5 text-xs font-medium text-ink hover:border-primary"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{t("inspectorRestoreBtn")}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {mutatedIndex !== null ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-debit">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("inspectorMutatedBanner", { index: mutatedIndex })}</span>
              </p>
            ) : null}

            {/* Dark payload block with exact mutated character highlighted */}
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-code-border bg-code-surface p-3.5 font-mono text-xs leading-relaxed text-code-ink">
              {mutatedIndex !== null ? (
                <>
                  <span>{activePayload.slice(0, mutatedIndex)}</span>
                  <mark className="rounded bg-code-highlight px-1 py-0.5 font-bold text-code-highlight-ink">
                    {activePayload[mutatedIndex]}
                  </mark>
                  <span>{activePayload.slice(mutatedIndex + 1)}</span>
                </>
              ) : (
                activePayload
              )}
            </pre>
          </section>

          {/* Delivery Attempts Table */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-ink">
              {t("inspectorAttempts")} ({event.attempts.length})
            </h3>
            <ol className="divide-y divide-line rounded-lg border lg-border bg-surface">
              {event.attempts.map((attempt) => (
                <li key={attempt.attemptNumber} className="p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-ink">
                        #{attempt.attemptNumber}
                      </span>
                      <StatusBadge
                        kind={
                          attempt.outcome === "success" ? "success" : "failed"
                        }
                        label={`HTTP ${attempt.httpStatus ?? "ERR"}`}
                        compact
                      />
                    </div>
                    <span className="tabular-money font-mono text-muted">
                      {formatLatencyMs(attempt.latencyMs, lang)} ·{" "}
                      {formatTimestamp(attempt.attemptedAt, lang)}
                    </span>
                  </div>
                  {attempt.errorMessage ? (
                    <p className="mt-1.5 text-debit">{attempt.errorMessage}</p>
                  ) : null}
                  {attempt.backoffMs > 0 ? (
                    <p className="mt-1 font-mono text-muted">
                      {t("whScheduleNote", {
                        schedule: attempt.productionScheduleLabel,
                        sandbox: attempt.sandboxDelayMs,
                      })}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </div>
  );
}
