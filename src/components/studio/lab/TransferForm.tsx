"use client";

import { RefreshCw, Send } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { ManualTransferParams } from "@/components/studio/hooks/useScenario";
import { useT } from "@/lib/copy";
import { formatMoneyMinor, useLang } from "@/lib/i18n";
import type {
  LedgerAccount,
  WebhookChaosMode,
} from "@/server/domain/ledger.types";

interface TransferFormProps {
  accounts: LedgerAccount[];
  busy: boolean;
  onSubmit: (params: ManualTransferParams) => Promise<unknown>;
}

export function TransferForm({ accounts, busy, onSubmit }: TransferFormProps) {
  const t = useT();
  const [lang] = useLang();

  const [sourceAccountId, setSourceAccountId] = useState("acct-treasury-1000");
  const [destinationAccountId, setDestinationAccountId] =
    useState("acct-escrow-2000");
  const [amountUsd, setAmountUsd] = useState("250.00");
  const [description, setDescription] = useState(
    "API Settlement Payout #INV-2026-205"
  );
  const [idempotencyKey, setIdempotencyKey] = useState(
    "idem_manual_settlement_205"
  );
  const [webhookMode, setWebhookMode] = useState<WebhookChaosMode>("healthy");
  const [validationError, setValidationError] = useState<string | null>(null);

  function handleRotateKey() {
    const rand = Math.random().toString(16).slice(2, 8);
    setIdempotencyKey(`idem_manual_${Date.now()}_${rand}`);
    setValidationError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    if (sourceAccountId === destinationAccountId) {
      setValidationError(t("errSameAccount"));
      return;
    }

    const parsed = Number.parseFloat(amountUsd);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setValidationError(t("errMinAmount"));
      return;
    }

    await onSubmit({
      sourceAccountId,
      destinationAccountId,
      amountMinor: Math.round(parsed * 100),
      description,
      idempotencyKey,
      webhookMode,
    });
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-4 space-y-3 border-t lg-border pt-4"
    >
      <div>
        <label
          htmlFor="lg-manual-from"
          className="block text-xs font-medium text-ink"
        >
          {t("formFrom")}
        </label>
        <select
          id="lg-manual-from"
          value={sourceAccountId}
          onChange={(e) => setSourceAccountId(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 text-sm text-ink"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({formatMoneyMinor(a.balanceMinor, lang)})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="lg-manual-to"
          className="block text-xs font-medium text-ink"
        >
          {t("formTo")}
        </label>
        <select
          id="lg-manual-to"
          value={destinationAccountId}
          onChange={(e) => setDestinationAccountId(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 text-sm text-ink"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({formatMoneyMinor(a.balanceMinor, lang)})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="lg-manual-amount"
          className="block text-xs font-medium text-ink"
        >
          {t("formAmount")}
        </label>
        <input
          id="lg-manual-amount"
          type="number"
          step="0.01"
          min="1"
          max="100000"
          value={amountUsd}
          onChange={(e) => setAmountUsd(e.target.value)}
          className="tabular-money mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 text-sm text-ink"
        />
        <p className="mt-1 text-xs text-muted">{t("formAmountHelp")}</p>
      </div>

      <div>
        <label
          htmlFor="lg-manual-desc"
          className="block text-xs font-medium text-ink"
        >
          {t("formDesc")}
        </label>
        <input
          id="lg-manual-desc"
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
          minLength={3}
          maxLength={200}
          className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 text-sm text-ink"
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="lg-manual-key"
            className="block text-xs font-medium text-ink"
          >
            {t("formKey")}
          </label>
          <button
            type="button"
            onClick={handleRotateKey}
            className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-xs font-medium text-primary hover:bg-primary-soft"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>{t("formNewKey")}</span>
          </button>
        </div>
        <input
          id="lg-manual-key"
          type="text"
          value={idempotencyKey}
          onChange={(e) => setIdempotencyKey(e.target.value)}
          required
          minLength={8}
          className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 font-mono text-xs text-ink"
        />
        <p className="mt-1 text-xs text-muted">{t("formKeyHelp")}</p>
      </div>

      <div>
        <label
          htmlFor="lg-manual-wh"
          className="block text-xs font-medium text-ink"
        >
          {t("formWebhook")}
        </label>
        <select
          id="lg-manual-wh"
          value={webhookMode}
          onChange={(e) => setWebhookMode(e.target.value as WebhookChaosMode)}
          className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 text-sm text-ink"
        >
          <option value="healthy">{t("whHealthy")}</option>
          <option value="flaky_500">{t("whFlaky")}</option>
          <option value="timeout">{t("whTimeout")}</option>
        </select>
      </div>

      {validationError ? (
        <p
          role="alert"
          className="rounded border border-debit/35 bg-debit-soft px-3 py-2 text-xs font-medium text-debit"
        >
          {validationError}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy}
        className="lg-transition touch-target inline-flex w-full items-center justify-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? t("formSubmitting") : t("formSubmit")}</span>
      </button>
    </form>
  );
}
