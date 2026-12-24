"use client";

import { Loader2, Play } from "lucide-react";
import type {
  LabScenarioId,
  ManualTransferParams,
} from "@/components/studio/hooks/useScenario";
import { TransferForm } from "@/components/studio/lab/TransferForm";
import { useT } from "@/lib/copy";
import type { LedgerAccount } from "@/server/domain/ledger.types";
import { cn } from "@/lib/utils";

interface ScenarioPickerProps {
  selected: LabScenarioId;
  onSelect: (scenario: LabScenarioId) => void;
  onRunPreset: () => void;
  onRunManual: (params: ManualTransferParams) => Promise<unknown>;
  accounts: LedgerAccount[];
  busy: boolean;
}

export function ScenarioPicker({
  selected,
  onSelect,
  onRunPreset,
  onRunManual,
  accounts,
  busy,
}: ScenarioPickerProps) {
  const t = useT();

  const scenarios: {
    id: LabScenarioId;
    title: string;
    desc: string;
  }[] = [
    {
      id: "duplicate_5x",
      title: t("scDuplicateTitle"),
      desc: t("scDuplicateDesc"),
    },
    {
      id: "webhook_fail",
      title: t("scWebhookFailTitle"),
      desc: t("scWebhookFailDesc"),
    },
    {
      id: "payload_changed",
      title: t("scPayloadChangedTitle"),
      desc: t("scPayloadChangedDesc"),
    },
    {
      id: "manual",
      title: t("scManualTitle"),
      desc: t("scManualDesc"),
    },
  ];

  const activeObj =
    scenarios.find((item) => item.id === selected) ?? scenarios[0]!;

  return (
    <section
      aria-label={t("labScenariosHeading")}
      className="rounded-lg border lg-border bg-surface p-4"
    >
      <h2 className="text-sm font-semibold text-ink">
        {t("labScenariosHeading")}
      </h2>

      {/* Mobile Dropdown Selector (< lg, plan §5.6) */}
      <div className="mt-3 lg:hidden">
        <label htmlFor="lg-mobile-scenario" className="sr-only">
          {t("labScenarioSelect")}
        </label>
        <select
          id="lg-mobile-scenario"
          value={selected}
          onChange={(e) => onSelect(e.target.value as LabScenarioId)}
          className="min-h-[44px] w-full rounded border lg-border bg-surface px-3 text-sm font-medium text-ink"
        >
          {scenarios.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-muted">{activeObj.desc}</p>
      </div>

      {/* Desktop Radio List (lg+, plan §5.5) */}
      <fieldset className="mt-3 hidden space-y-2 lg:block">
        <legend className="sr-only">{t("labScenarioSelect")}</legend>
        {scenarios.map((item) => {
          const checked = selected === item.id;
          return (
            <label
              key={item.id}
              className={cn(
                "lg-transition flex cursor-pointer items-start gap-2.5 rounded border p-3",
                checked
                  ? "border-primary bg-primary-soft"
                  : "lg-border bg-surface hover:border-line-strong"
              )}
            >
              <input
                type="radio"
                name="lab-scenario"
                value={item.id}
                checked={checked}
                onChange={() => onSelect(item.id)}
                className="mt-0.5 accent-primary"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{item.title}</p>
                <p className="mt-0.5 text-xs leading-snug text-muted">
                  {item.desc}
                </p>
              </div>
            </label>
          );
        })}
      </fieldset>

      {/* Primary Run Button (Desktop only for presets; mobile uses sticky bottom bar) */}
      {selected !== "manual" ? (
        <div className="mt-4 hidden lg:block">
          <button
            type="button"
            disabled={busy}
            onClick={onRunPreset}
            className="lg-transition touch-target inline-flex w-full items-center justify-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{busy ? t("labRunning") : t("labRun")}</span>
          </button>
        </div>
      ) : (
        <TransferForm
          accounts={accounts}
          busy={busy}
          onSubmit={onRunManual}
        />
      )}
    </section>
  );
}
