"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { formatLatencyMs, useLang } from "@/lib/i18n";

export interface PlaygroundResponseState {
  status: number;
  ok: boolean;
  durationMs: number;
  headers: Record<string, string>;
  bodyText: string;
}

interface ResponseViewerProps {
  response: PlaygroundResponseState | null;
}

export function ResponseViewer({ response }: ResponseViewerProps) {
  const t = useT();
  const [lang] = useLang();
  const [copied, setCopied] = useState(false);

  async function handleCopyJson() {
    if (!response) return;
    try {
      await navigator.clipboard.writeText(response.bodyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <section
      aria-label={t("apiResponseHeading")}
      className="flex h-full flex-col rounded-lg border lg-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b lg-border pb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">
            {t("apiResponseHeading")}
          </h2>
          {response ? (
            <StatusBadge
              kind={
                response.ok
                  ? "success"
                  : response.status === 409
                    ? "dead_letter"
                    : "failed"
              }
              label={`HTTP ${response.status}`}
              compact
            />
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {response ? (
            <>
              <span className="tabular-money font-mono text-xs text-muted">
                {formatLatencyMs(response.durationMs, lang)}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-2.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
              >
                {copied ? (
                  <Check
                    className="h-3.5 w-3.5 text-credit"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? t("copied") : t("apiCopyJson")}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {!response ? (
        <div className="flex flex-1 items-center justify-center py-16 text-center text-sm text-muted">
          {t("apiResponseEmpty")}
        </div>
      ) : (
        <div className="mt-3 flex flex-1 flex-col space-y-3">
          {Object.keys(response.headers).length > 0 ? (
            <div>
              <p className="text-xs font-medium text-muted">
                {t("apiHeadersHeading")}
              </p>
              <dl className="mt-1.5 flex flex-wrap gap-2">
                {Object.entries(response.headers).map(([key, val]) => (
                  <div
                    key={key}
                    className="rounded border lg-border bg-ground px-2.5 py-1 font-mono text-xs"
                  >
                    <dt className="inline text-muted">{key}: </dt>
                    <dd className="inline font-medium text-ink">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          <pre className="max-h-[540px] flex-1 overflow-auto rounded border border-code-border bg-code-surface p-3.5 font-mono text-xs leading-relaxed text-code-ink">
            {response.bodyText}
          </pre>
        </div>
      )}
    </section>
  );
}
