"use client";

import { useCallback, useState } from "react";
import { recordActivity } from "@/components/studio/hooks/useActivityLog";
import { useLedger } from "@/components/studio/hooks/useLedger";
import {
  EndpointForm,
  type PlaygroundRequestSpec,
} from "@/components/studio/playground/EndpointForm";
import {
  type PlaygroundResponseState,
  ResponseViewer,
} from "@/components/studio/playground/ResponseViewer";
import { useT } from "@/lib/copy";

const INTERESTING_HEADERS = [
  "idempotency-status",
  "idempotency-key",
  "x-ratelimit-remaining",
  "retry-after",
  "location",
  "cache-control",
];

export function PlaygroundView() {
  const t = useT();
  const { snapshot, refresh } = useLedger();

  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<PlaygroundResponseState | null>(null);

  const handleExecute = useCallback(
    async (spec: PlaygroundRequestSpec) => {
      setBusy(true);
      const started = performance.now();
      try {
        const res = await fetch(spec.path, {
          method: spec.method,
          headers: spec.headers,
          body: spec.bodyJson,
          cache: "no-store",
        });

        const durationMs = Number((performance.now() - started).toFixed(2));
        const rawText = await res.text();
        let prettyText = rawText;
        try {
          prettyText = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          // keep raw text if not JSON
        }

        const extractedHeaders: Record<string, string> = {};
        for (const key of INTERESTING_HEADERS) {
          const val = res.headers.get(key);
          if (val) extractedHeaders[key] = val;
        }

        setResponse({
          status: res.status,
          ok: res.ok,
          durationMs,
          headers: extractedHeaders,
          bodyText: prettyText,
        });

        if (spec.method === "POST") {
          recordActivity({
            kind: spec.endpointId === "post_transfers" ? "transfer" : "webhook",
            titleKey: "navApi",
            summary: `${spec.method} ${spec.path} → HTTP ${res.status}`,
            href: "/studio/api",
            statusTone: res.ok ? "ok" : "warn",
          });
          await refresh();
        }
      } catch (err) {
        setResponse({
          status: 0,
          ok: false,
          durationMs: Number((performance.now() - started).toFixed(2)),
          headers: {},
          bodyText: JSON.stringify(
            {
              error: {
                code: "NETWORK_ERROR",
                message: err instanceof Error ? err.message : "Network error",
              },
            },
            null,
            2
          ),
        });
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
      <div>
        <h1 className="text-xl font-semibold text-ink sm:text-[28px] sm:leading-tight">
          {t("apiPageTitle")}
        </h1>
        <p className="mt-1 text-sm text-muted">{t("apiPageSub")}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-6">
          <EndpointForm
            accounts={snapshot?.accounts ?? []}
            webhookEvents={snapshot?.webhookEvents ?? []}
            busy={busy}
            onExecute={handleExecute}
          />
        </div>
        <div className="lg:col-span-6">
          <ResponseViewer response={response} />
        </div>
      </div>
    </div>
  );
}
