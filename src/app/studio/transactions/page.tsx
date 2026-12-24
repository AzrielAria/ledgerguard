import type { Metadata } from "next";
import { TransactionList } from "@/components/studio/transactions/TransactionList";

export const metadata: Metadata = {
  title: "Transactions & Trace Explorer",
  description:
    "Inspect session transactions, filter by status or Idempotency-Key, and monitor honest telemetry.",
};

export default function StudioTransactionsPage() {
  return <TransactionList />;
}
