"use client";

import { ShieldCheck } from "lucide-react";
import { useT } from "@/lib/copy";
import { formatMoneyMinor, useLang } from "@/lib/i18n";
import type { LedgerEntry } from "@/server/domain/ledger.types";

interface LedgerTableProps {
  entries: LedgerEntry[];
}

export function LedgerTable({ entries }: LedgerTableProps) {
  const t = useT();
  const [lang] = useLang();

  const totalDebit = entries
    .filter((e) => e.direction === "debit")
    .reduce((sum, e) => sum + Math.abs(e.signedAmountMinor), 0);

  const totalCredit = entries
    .filter((e) => e.direction === "credit")
    .reduce((sum, e) => sum + Math.abs(e.signedAmountMinor), 0);

  const netDelta = entries.reduce((sum, e) => sum + e.signedAmountMinor, 0);

  return (
    <div className="overflow-x-auto rounded-lg border lg-border bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b lg-border bg-ground text-xs font-semibold text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5">
              {t("ledgerColAccount")}
            </th>
            <th scope="col" className="px-4 py-2.5 text-right">
              {t("ledgerColDebit")}
            </th>
            <th scope="col" className="px-4 py-2.5 text-right">
              {t("ledgerColCredit")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td className="px-4 py-3">
                <p className="font-medium text-ink">{entry.accountName}</p>
                <p className="font-mono text-xs text-muted">
                  {entry.accountCode}
                </p>
              </td>
              <td className="tabular-money px-4 py-3 text-right font-medium text-debit">
                {entry.direction === "debit"
                  ? `-${formatMoneyMinor(Math.abs(entry.signedAmountMinor), lang)}`
                  : "—"}
              </td>
              <td className="tabular-money px-4 py-3 text-right font-medium text-credit">
                {entry.direction === "credit"
                  ? `+${formatMoneyMinor(Math.abs(entry.signedAmountMinor), lang)}`
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 lg-border bg-ground text-xs font-semibold">
          <tr>
            <td className="px-4 py-3 text-ink">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck
                  className="h-4 w-4 text-credit"
                  aria-hidden="true"
                />
                <span>
                  {t("ledgerTotal")} ·{" "}
                  {netDelta === 0
                    ? t("ledgerBalancedProof")
                    : `Δ ${formatMoneyMinor(netDelta, lang)}`}
                </span>
              </span>
            </td>
            <td className="tabular-money px-4 py-3 text-right text-debit">
              -{formatMoneyMinor(totalDebit, lang)}
            </td>
            <td className="tabular-money px-4 py-3 text-right text-credit">
              +{formatMoneyMinor(totalCredit, lang)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
