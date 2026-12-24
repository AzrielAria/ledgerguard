import type { Metadata } from "next";
import { Suspense } from "react";
import { TraceDetail } from "@/components/studio/transactions/TraceDetail";

export const metadata: Metadata = {
  title: "Transaction Trace",
  description:
    "Detailed execution trace showing incoming requests, idempotent replays, double-entry debit/credit lines, and signed webhook deliveries.",
};

async function TraceDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TraceDetail transactionId={id} />;
}

export default function StudioTransactionTracePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
          <div className="h-48 animate-pulse rounded-lg border lg-border bg-surface" />
        </div>
      }
    >
      <TraceDetailLoader params={params} />
    </Suspense>
  );
}
