"use client";

import {
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { useT } from "@/lib/copy";
import type { WebhookEvent } from "@/server/domain/ledger.types";
import type { SignatureVerificationResult } from "@/server/webhooks/hmac";

interface SignatureVerifierProps {
  latestEvent: WebhookEvent | null;
}

export function SignatureVerifier({ latestEvent }: SignatureVerifierProps) {
  const t = useT();

  const [editedHeader, setEditedHeader] = useState<string | null>(null);
  const [editedPayload, setEditedPayload] = useState<string | null>(null);
  const [mutatedIndex, setMutatedIndex] = useState<number | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verdict, setVerdict] = useState<SignatureVerificationResult | null>(
    null
  );

  const headerValue = editedHeader ?? latestEvent?.signatureHeader ?? "";
  const payloadValue = editedPayload ?? latestEvent?.payloadJson ?? "";

  async function verify(payload: string, header: string) {
    if (!payload.trim() || !header.trim()) return;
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
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void verify(payloadValue, headerValue);
  }

  function handleMutateOneChar() {
    const base = latestEvent?.payloadJson ?? payloadValue;
    if (!base) return;
    const match = /"amountMinor":(\d+)/.exec(base);
    const idx =
      match && match.index !== undefined
        ? match.index + '"amountMinor":'.length
        : Math.min(base.length - 1, 8);
    const ch = base[idx] ?? "1";
    const nextChar =
      /\d/.test(ch) ? (ch === "9" ? "8" : String(Number(ch) + 1)) : ch === "A" ? "B" : "A";
    const nextPayload = base.slice(0, idx) + nextChar + base.slice(idx + 1);
    const baseHeader = latestEvent?.signatureHeader ?? headerValue;
    setEditedPayload(nextPayload);
    setEditedHeader(baseHeader);
    setMutatedIndex(idx);
    void verify(nextPayload, baseHeader);
  }

  function handleSimulateStale() {
    const baseHeader = latestEvent?.signatureHeader ?? headerValue;
    const basePayload = latestEvent?.payloadJson ?? payloadValue;
    if (!baseHeader || !basePayload) return;
    const match = /t=(\d+)/.exec(baseHeader);
    const currentTs = match ? Number(match[1]) : 1_760_000_000;
    const staleHeader = baseHeader.replace(
      /t=\d+/,
      `t=${Math.max(1, currentTs - 600)}`
    );
    setEditedHeader(staleHeader);
    setEditedPayload(basePayload);
    setMutatedIndex(null);
    void verify(basePayload, staleHeader);
  }

  function handleRestore() {
    setEditedHeader(null);
    setEditedPayload(null);
    setMutatedIndex(null);
    setVerdict(null);
  }

  const localizedReason =
    verdict?.errorCode === "expired"
      ? t("microStaleSignature")
      : (verdict?.reason ?? "");

  return (
    <section
      aria-label={t("verifierTitle")}
      className="rounded-lg border lg-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b lg-border pb-3">
        <div>
          <h2 className="text-base font-semibold text-ink">
            {t("verifierTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{t("verifierSub")}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={!payloadValue || verifying}
            onClick={handleMutateOneChar}
            className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border border-debit/40 bg-debit-soft px-2.5 text-xs font-medium text-debit hover:border-debit disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("inspectorMutateBtn")}</span>
          </button>
          <button
            type="button"
            disabled={!headerValue || verifying}
            onClick={handleSimulateStale}
            className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border border-warn/40 bg-warn-soft px-2.5 text-xs font-medium text-warn hover:border-warn disabled:opacity-50"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("inspectorExpireBtn")}</span>
          </button>
          {editedHeader !== null || editedPayload !== null ? (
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

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <label
            htmlFor="lg-verify-header"
            className="block text-xs font-medium text-ink"
          >
            {t("verifierHeaderLabel")}
          </label>
          <input
            id="lg-verify-header"
            type="text"
            value={headerValue}
            onChange={(e) => setEditedHeader(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded border border-code-border bg-code-surface px-3 font-mono text-xs text-code-ink"
          />
        </div>

        <div>
          <label
            htmlFor="lg-verify-payload"
            className="block text-xs font-medium text-ink"
          >
            {t("verifierPayloadLabel")}
          </label>
          <textarea
            id="lg-verify-payload"
            rows={4}
            value={payloadValue}
            onChange={(e) => {
              setEditedPayload(e.target.value);
              setMutatedIndex(null);
            }}
            className="mt-1 w-full rounded border border-code-border bg-code-surface p-3 font-mono text-xs leading-relaxed text-code-ink"
          />
        </div>

        {mutatedIndex !== null ? (
          <div className="space-y-1">
            <p className="text-xs font-medium text-debit">
              {t("inspectorMutatedBanner", { index: mutatedIndex })}
            </p>
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded border border-code-border bg-code-surface p-2.5 font-mono text-xs text-code-ink">
              <span>{payloadValue.slice(0, mutatedIndex)}</span>
              <mark className="rounded bg-code-highlight px-1 py-0.5 font-bold text-code-highlight-ink">
                {payloadValue[mutatedIndex]}
              </mark>
              <span>{payloadValue.slice(mutatedIndex + 1)}</span>
            </pre>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={verifying || !payloadValue || !headerValue}
            className="lg-transition touch-target inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {verifying ? t("verifierRunningBtn") : t("verifierRunBtn")}
            </span>
          </button>

          {verdict ? (
            <div
              role="status"
              className={
                verdict.valid
                  ? "inline-flex items-center gap-2 rounded border border-credit/40 bg-credit-soft px-3 py-2 text-xs text-credit"
                  : "inline-flex items-center gap-2 rounded border border-debit/40 bg-debit-soft px-3 py-2 text-xs text-debit"
              }
            >
              {verdict.valid ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="font-semibold">
                {verdict.valid
                  ? t("verifierValidTitle")
                  : t("verifierInvalidTitle")}
                :
              </span>
              <span className="text-ink">{localizedReason}</span>
            </div>
          ) : null}
        </div>
      </form>
    </section>
  );
}
