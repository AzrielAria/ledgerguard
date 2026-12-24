"use client";

import { useCallback, useState } from "react";
import { recordActivity } from "@/components/studio/hooks/useActivityLog";
import { useLedger } from "@/components/studio/hooks/useLedger";
import type { CopyKey } from "@/lib/copy";
import { useT } from "@/lib/copy";
import {
  formatLatencyMs,
  formatMoneyMinor,
  useLang,
  usePrefersReducedMotion,
} from "@/lib/i18n";
import type {
  TraceStatus,
  TransferResult,
  WebhookChaosMode,
} from "@/server/domain/ledger.types";

export type LabScenarioId =
  | "duplicate_5x"
  | "webhook_fail"
  | "payload_changed"
  | "manual";

export interface RailNoteSpec {
  key: CopyKey;
  vars?: Record<string, string | number>;
  amountMinor?: number;
  latencyMs?: number;
}

export interface RailVisualState {
  requestCount: number;
  requestStatus: TraceStatus;
  lockStatus: TraceStatus;
  lockNote: string;
  lockNoteSpec?: RailNoteSpec;
  replayedCount: number;
  ledgerStatus: TraceStatus;
  ledgerNote: string;
  ledgerNoteSpec?: RailNoteSpec;
  webhookStatus: TraceStatus;
  webhookNote: string;
  webhookNoteSpec?: RailNoteSpec;
}

export interface ScenarioRunOutcome {
  scenario: LabScenarioId;
  tone: "ok" | "warn" | "error";
  headline: string;
  headlineSpec?: RailNoteSpec;
  microcopy: string | null;
  microcopySpec?: RailNoteSpec;
  transactionId: string | null;
  webhookId: string | null;
  idempotencyKey: string;
  httpSummary: string;
  latencyMs: number | null;
}

export interface ManualTransferParams {
  sourceAccountId: string;
  destinationAccountId: string;
  amountMinor: number;
  description: string;
  idempotencyKey: string;
  webhookMode: WebhookChaosMode;
}

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: {
      reasonCode?: string;
      accountName?: string;
      availableMinor?: number;
    };
  };
}

function makeKey(prefix: string): string {
  const rand = Math.random().toString(16).slice(2, 10);
  return `idem_${prefix}_${Date.now()}_${rand}`;
}

export function createInitialRailState(scenario: LabScenarioId): RailVisualState {
  return {
    requestCount: scenario === "duplicate_5x" ? 5 : scenario === "payload_changed" ? 2 : 1,
    requestStatus: "waiting",
    lockStatus: "waiting",
    lockNote: "",
    replayedCount: 0,
    ledgerStatus: "waiting",
    ledgerNote: "",
    webhookStatus: "waiting",
    webhookNote: "",
  };
}

export function useScenario() {
  const t = useT();
  const [lang] = useLang();
  const reducedMotion = usePrefersReducedMotion();
  const { refresh, markBalanceDeltas } = useLedger();

  const [selectedScenario, setSelectedScenario] =
    useState<LabScenarioId>("duplicate_5x");
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<RailVisualState>(() =>
    createInitialRailState("duplicate_5x")
  );
  const [outcome, setOutcome] = useState<ScenarioRunOutcome | null>(null);

  const pauseStep = useCallback(
    async (ms: number) => {
      if (reducedMotion || ms <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, ms));
    },
    [reducedMotion]
  );

  const selectScenario = useCallback((next: LabScenarioId) => {
    setSelectedScenario(next);
    setRail(createInitialRailState(next));
    setOutcome(null);
  }, []);

  const runPresetScenario = useCallback(
    async (scenarioOverride?: Exclude<LabScenarioId, "manual">) => {
      const target =
        scenarioOverride ??
        (selectedScenario === "manual" ? "duplicate_5x" : selectedScenario);
      setBusy(true);
      setOutcome(null);

      try {
        if (target === "duplicate_5x") {
          const sharedKey = makeKey("race5x");
          setRail({
            requestCount: 5,
            requestStatus: "running",
            lockStatus: "waiting",
            lockNote: "",
            replayedCount: 0,
            ledgerStatus: "waiting",
            ledgerNote: "",
            webhookStatus: "waiting",
            webhookNote: "",
          });

          const payload = {
            sourceAccountId: "acct-treasury-1000",
            destinationAccountId: "acct-payout-3000",
            amountMinor: 15_000,
            description: "5x Concurrent Payout Stress Test",
            webhookMode: "healthy" as const,
          };

          const responses = await Promise.all(
            Array.from({ length: 5 }).map(() =>
              fetch("/api/v1/transfers", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Idempotency-Key": sharedKey,
                },
                body: JSON.stringify(payload),
              }).then(async (res) => ({
                httpStatus: res.status,
                idemStatus: res.headers.get("Idempotency-Status") ?? "unknown",
                body: (await res.json()) as { data?: TransferResult },
              }))
            )
          );

          const primary = responses.find((r) => r.body.data)?.body.data;
          if (!primary) throw new Error(t("errGeneric", { status: 500 }));

          const created = responses.filter(
            (r) => r.idemStatus === "created"
          ).length;
          const replayed = responses.length - created;
          const lastAttempt =
            primary.webhookEvent.attempts[
              primary.webhookEvent.attempts.length - 1
            ];
          const measuredMs = lastAttempt?.latencyMs ?? null;

          // Step-by-step animated rail progression (instant if prefers-reduced-motion)
          if (!reducedMotion) {
            setRail((prev) => ({
              ...prev,
              requestStatus: "success",
              lockStatus: "running",
            }));
            await pauseStep(240);
            setRail((prev) => ({
              ...prev,
              lockStatus: "success",
              lockNote: t("railLockReplayed", { n: replayed }),
              replayedCount: replayed,
              ledgerStatus: "running",
            }));
            await pauseStep(240);
            setRail((prev) => ({
              ...prev,
              ledgerStatus: "success",
              ledgerNote: t("railLedgerDelta", {
                debit: formatMoneyMinor(-15_000, lang),
                credit: `+${formatMoneyMinor(15_000, lang)}`,
              }),
              webhookStatus: "running",
            }));
            await pauseStep(220);
          }

          setRail({
            requestCount: 5,
            requestStatus: "success",
            lockStatus: "success",
            lockNote: t("railLockReplayed", { n: replayed }),
            lockNoteSpec: { key: "railLockReplayed", vars: { n: replayed } },
            replayedCount: replayed,
            ledgerStatus: "success",
            ledgerNote: t("railLedgerDelta", {
              debit: formatMoneyMinor(-15_000, lang),
              credit: `+${formatMoneyMinor(15_000, lang)}`,
            }),
            ledgerNoteSpec: { key: "railLedgerDelta", amountMinor: 15_000 },
            webhookStatus: "success",
            webhookNote: t("railWebhookDelivered", {
              ms:
                measuredMs !== null
                  ? formatLatencyMs(measuredMs, lang)
                  : "0 ms",
            }),
            webhookNoteSpec: {
              key: "railWebhookDelivered",
              latencyMs: measuredMs ?? 0,
            },
          });

          markBalanceDeltas({
            "acct-treasury-1000": -15_000,
            "acct-payout-3000": 15_000,
          });

          const nextOutcome: ScenarioRunOutcome = {
            scenario: "duplicate_5x",
            tone: "ok",
            headline: t("resultDuplicateSummary", { replayed }),
            headlineSpec: {
              key: "resultDuplicateSummary",
              vars: { replayed },
            },
            microcopy: t("microDuplicate"),
            microcopySpec: { key: "microDuplicate" },
            transactionId: primary.transaction.id,
            webhookId: primary.webhookEvent.id,
            idempotencyKey: sharedKey,
            httpSummary: `POST /api/v1/transfers × 5 → ${responses
              .map((r) => r.httpStatus)
              .join(", ")}`,
            latencyMs: measuredMs,
          };
          setOutcome(nextOutcome);
          recordActivity({
            kind: "transfer",
            titleKey: "scDuplicateTitle",
            summary: nextOutcome.headline,
            href: `/studio/transactions/${primary.transaction.id}`,
            statusTone: "ok",
          });
          await refresh();
          return nextOutcome;
        }

        if (target === "webhook_fail") {
          const key = makeKey("dlq500");
          setRail({
            requestCount: 1,
            requestStatus: "running",
            lockStatus: "waiting",
            lockNote: "",
            replayedCount: 0,
            ledgerStatus: "waiting",
            ledgerNote: "",
            webhookStatus: "waiting",
            webhookNote: "",
          });

          const res = await fetch("/api/v1/transfers", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify({
              sourceAccountId: "acct-escrow-2000",
              destinationAccountId: "acct-revenue-4000",
              amountMinor: 7_500,
              description: "Partner Webhook Outage Payout",
              webhookMode: "flaky_500",
            }),
          });

          const json = (await res.json()) as { data?: TransferResult };
          if (!res.ok || !json.data) {
            throw new Error(t("errGeneric", { status: res.status }));
          }

          const event = json.data.webhookEvent;
          const lastAttempt = event.attempts[event.attempts.length - 1];

          if (!reducedMotion) {
            setRail((prev) => ({
              ...prev,
              requestStatus: "success",
              lockStatus: "success",
              lockNote: t("railLockSingle"),
              ledgerStatus: "running",
            }));
            await pauseStep(240);
            setRail((prev) => ({
              ...prev,
              ledgerStatus: "success",
              ledgerNote: t("railLedgerDelta", {
                debit: formatMoneyMinor(-7_500, lang),
                credit: `+${formatMoneyMinor(7_500, lang)}`,
              }),
              webhookStatus: "running",
            }));
            await pauseStep(260);
          }

          setRail({
            requestCount: 1,
            requestStatus: "success",
            lockStatus: "success",
            lockNote: t("railLockSingle"),
            lockNoteSpec: { key: "railLockSingle" },
            replayedCount: 0,
            ledgerStatus: "success",
            ledgerNote: t("railLedgerDelta", {
              debit: formatMoneyMinor(-7_500, lang),
              credit: `+${formatMoneyMinor(7_500, lang)}`,
            }),
            ledgerNoteSpec: { key: "railLedgerDelta", amountMinor: 7_500 },
            webhookStatus: "failed",
            webhookNote: t("railWebhookDlq", {
              status: lastAttempt?.httpStatus ?? 500,
              attempts: event.attemptCount,
            }),
            webhookNoteSpec: {
              key: "railWebhookDlq",
              vars: {
                status: lastAttempt?.httpStatus ?? 500,
                attempts: event.attemptCount,
              },
            },
          });

          markBalanceDeltas({
            "acct-escrow-2000": -7_500,
            "acct-revenue-4000": 7_500,
          });

          const nextOutcome: ScenarioRunOutcome = {
            scenario: "webhook_fail",
            tone: "warn",
            headline: t("resultWebhookFailSummary", { id: event.id }),
            headlineSpec: {
              key: "resultWebhookFailSummary",
              vars: { id: event.id },
            },
            microcopy: null,
            transactionId: json.data.transaction.id,
            webhookId: event.id,
            idempotencyKey: key,
            httpSummary: `POST /api/v1/transfers → 201 · Webhook ${event.attemptCount}/3 failed → DLQ`,
            latencyMs: lastAttempt?.latencyMs ?? null,
          };
          setOutcome(nextOutcome);
          recordActivity({
            kind: "webhook",
            titleKey: "scWebhookFailTitle",
            summary: nextOutcome.headline,
            href: `/studio/webhooks?event=${event.id}`,
            statusTone: "warn",
          });
          await refresh();
          return nextOutcome;
        }

        // Scenario 3: Payload changed on same Idempotency-Key -> HTTP 422
        const sharedKey = makeKey("mismatch");
        setRail({
          requestCount: 2,
          requestStatus: "running",
          lockStatus: "waiting",
          lockNote: "",
          replayedCount: 0,
          ledgerStatus: "waiting",
          ledgerNote: "",
          webhookStatus: "waiting",
          webhookNote: "",
        });

        const firstRes = await fetch("/api/v1/transfers", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": sharedKey,
          },
          body: JSON.stringify({
            sourceAccountId: "acct-treasury-1000",
            destinationAccountId: "acct-escrow-2000",
            amountMinor: 10_000,
            description: "Original Settlement ($100.00)",
            webhookMode: "healthy",
          }),
        });
        const firstJson = (await firstRes.json()) as { data?: TransferResult };
        if (!firstRes.ok || !firstJson.data) {
          throw new Error(t("errGeneric", { status: firstRes.status }));
        }

        if (!reducedMotion) {
          setRail((prev) => ({
            ...prev,
            requestStatus: "success",
            lockStatus: "running",
          }));
          await pauseStep(260);
        }

        // Send mutated amount with the EXACT same Idempotency-Key -> expect 422
        const secondRes = await fetch("/api/v1/transfers", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": sharedKey,
          },
          body: JSON.stringify({
            sourceAccountId: "acct-treasury-1000",
            destinationAccountId: "acct-escrow-2000",
            amountMinor: 99_900,
            description: "Original Settlement ($100.00)",
            webhookMode: "healthy",
          }),
        });

        setRail({
          requestCount: 2,
          requestStatus: "success",
          lockStatus: "failed",
          lockNote: t("railLockMismatch"),
          lockNoteSpec: { key: "railLockMismatch" },
          replayedCount: 0,
          ledgerStatus: "skipped",
          ledgerNote: t("railLedgerNotChanged"),
          ledgerNoteSpec: { key: "railLedgerNotChanged" },
          webhookStatus: "skipped",
          webhookNote: t("railWebhookSkipped"),
          webhookNoteSpec: { key: "railWebhookSkipped" },
        });

        markBalanceDeltas({
          "acct-treasury-1000": -10_000,
          "acct-escrow-2000": 10_000,
        });

        const nextOutcome: ScenarioRunOutcome = {
          scenario: "payload_changed",
          tone: "error",
          headline: t("resultMismatchSummary"),
          headlineSpec: { key: "resultMismatchSummary" },
          microcopy: t("microPayloadMismatch"),
          microcopySpec: { key: "microPayloadMismatch" },
          transactionId: firstJson.data.transaction.id,
          webhookId: firstJson.data.webhookEvent.id,
          idempotencyKey: sharedKey,
          httpSummary: `Req 1 → HTTP ${firstRes.status} · Req 2 (amount changed) → HTTP ${secondRes.status}`,
          latencyMs: null,
        };
        setOutcome(nextOutcome);
        recordActivity({
          kind: "transfer",
          titleKey: "scPayloadChangedTitle",
          summary: t("microPayloadMismatch"),
          href: `/studio/transactions/${firstJson.data.transaction.id}`,
          statusTone: "warn",
        });
        await refresh();
        return nextOutcome;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : t("errGeneric", { status: 500 });
        setRail((prev) => ({
          ...prev,
          requestStatus: "failed",
        }));
        setOutcome({
          scenario: target,
          tone: "error",
          headline: message,
          microcopy: null,
          transactionId: null,
          webhookId: null,
          idempotencyKey: "—",
          httpSummary: "Request aborted",
          latencyMs: null,
        });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [lang, markBalanceDeltas, pauseStep, reducedMotion, refresh, selectedScenario, t]
  );

  const runManualTransfer = useCallback(
    async (params: ManualTransferParams) => {
      setBusy(true);
      setOutcome(null);
      setRail({
        requestCount: 1,
        requestStatus: "running",
        lockStatus: "waiting",
        lockNote: "",
        replayedCount: 0,
        ledgerStatus: "waiting",
        ledgerNote: "",
        webhookStatus: "waiting",
        webhookNote: "",
      });

      try {
        const res = await fetch("/api/v1/transfers", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": params.idempotencyKey.trim(),
          },
          body: JSON.stringify({
            sourceAccountId: params.sourceAccountId,
            destinationAccountId: params.destinationAccountId,
            amountMinor: params.amountMinor,
            description: params.description.trim(),
            webhookMode: params.webhookMode,
          }),
        });

        const json = (await res.json()) as {
          data?: TransferResult;
        } & ApiErrorPayload;

        if (!res.ok || !json.data) {
          const reasonCode = json.error?.details?.reasonCode;
          let microcopy: string | null = null;
          if (reasonCode === "PAYLOAD_MISMATCH") {
            microcopy = t("microPayloadMismatch");
          } else if (reasonCode === "INSUFFICIENT_FUNDS") {
            microcopy = t("microInsufficientFunds", {
              account: json.error?.details?.accountName ?? "Treasury",
              amount: formatMoneyMinor(
                json.error?.details?.availableMinor ?? 0,
                lang
              ),
            });
          }

          setRail({
            requestCount: 1,
            requestStatus: "success",
            lockStatus: reasonCode === "PAYLOAD_MISMATCH" ? "failed" : "success",
            lockNote:
              reasonCode === "PAYLOAD_MISMATCH"
                ? t("railLockMismatch")
                : t("railLockSingle"),
            replayedCount: 0,
            ledgerStatus:
              reasonCode === "PAYLOAD_MISMATCH" ? "skipped" : "failed",
            ledgerNote: t("railLedgerNotChanged"),
            webhookStatus: "skipped",
            webhookNote: t("railWebhookSkipped"),
          });

          const errOutcome: ScenarioRunOutcome = {
            scenario: "manual",
            tone: "error",
            headline:
              microcopy ??
              json.error?.message ??
              t("errGeneric", { status: res.status }),
            microcopy,
            transactionId: null,
            webhookId: null,
            idempotencyKey: params.idempotencyKey,
            httpSummary: `POST /api/v1/transfers → HTTP ${res.status}`,
            latencyMs: null,
          };
          setOutcome(errOutcome);
          return errOutcome;
        }

        const data = json.data;
        const isReplay = data.idempotencyStatus !== "created";
        const lastAttempt =
          data.webhookEvent.attempts[data.webhookEvent.attempts.length - 1];
        const whDelivered = data.webhookEvent.status === "delivered";

        if (!reducedMotion) {
          setRail((prev) => ({
            ...prev,
            requestStatus: "success",
            lockStatus: "running",
          }));
          await pauseStep(200);
          setRail((prev) => ({
            ...prev,
            lockStatus: "success",
            lockNote: isReplay
              ? t("railLockReplayed", { n: 1 })
              : t("railLockSingle"),
            replayedCount: isReplay ? 1 : 0,
            ledgerStatus: "running",
          }));
          await pauseStep(200);
        }

        setRail({
          requestCount: 1,
          requestStatus: "success",
          lockStatus: "success",
          lockNote: isReplay
            ? t("railLockReplayed", { n: 1 })
            : t("railLockSingle"),
          replayedCount: isReplay ? 1 : 0,
          ledgerStatus: isReplay ? "skipped" : "success",
          ledgerNote: isReplay
            ? t("railLedgerNotChanged")
            : t("railLedgerDelta", {
                debit: formatMoneyMinor(-params.amountMinor, lang),
                credit: `+${formatMoneyMinor(params.amountMinor, lang)}`,
              }),
          webhookStatus: isReplay
            ? "skipped"
            : whDelivered
              ? "success"
              : "failed",
          webhookNote: isReplay
            ? t("microDuplicate")
            : whDelivered
              ? t("railWebhookDelivered", {
                  ms: formatLatencyMs(lastAttempt?.latencyMs ?? 0, lang),
                })
              : t("railWebhookDlq", {
                  status: lastAttempt?.httpStatus ?? 500,
                  attempts: data.webhookEvent.attemptCount,
                }),
        });

        if (!isReplay) {
          markBalanceDeltas({
            [params.sourceAccountId]: -params.amountMinor,
            [params.destinationAccountId]: params.amountMinor,
          });
        } else {
          markBalanceDeltas({});
        }

        const nextOutcome: ScenarioRunOutcome = {
          scenario: "manual",
          tone: whDelivered ? "ok" : "warn",
          headline: isReplay
            ? t("resultManualReplayed", { ref: data.transaction.referenceCode })
            : t("resultManualCreated", {
                ref: data.transaction.referenceCode,
                amount: formatMoneyMinor(data.transaction.amountMinor, lang),
              }),
          microcopy: isReplay ? t("microDuplicate") : null,
          transactionId: data.transaction.id,
          webhookId: data.webhookEvent.id,
          idempotencyKey: params.idempotencyKey,
          httpSummary: `POST /api/v1/transfers → HTTP ${res.status} (${data.idempotencyStatus})`,
          latencyMs: lastAttempt?.latencyMs ?? null,
        };

        setOutcome(nextOutcome);
        recordActivity({
          kind: "transfer",
          titleKey: "scManualTitle",
          summary: nextOutcome.headline,
          href: `/studio/transactions/${data.transaction.id}`,
          statusTone: whDelivered ? "ok" : "warn",
        });
        await refresh();
        return nextOutcome;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : t("errGeneric", { status: 500 });
        setOutcome({
          scenario: "manual",
          tone: "error",
          headline: message,
          microcopy: null,
          transactionId: null,
          webhookId: null,
          idempotencyKey: params.idempotencyKey,
          httpSummary: "Network error",
          latencyMs: null,
        });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [lang, markBalanceDeltas, pauseStep, reducedMotion, refresh, t]
  );

  return {
    selectedScenario,
    selectScenario,
    busy,
    rail,
    outcome,
    runPresetScenario,
    runManualTransfer,
  };
}
