import type { Metadata } from "next";
import { Suspense } from "react";
import { LabView } from "@/components/studio/lab/LabView";

export const metadata: Metadata = {
  title: "Reliability Lab",
  description:
    "Interactive Rel Transaksi simulator for concurrent 5x Idempotency-Key deduplication, double-entry commits, and webhook DLQ recovery.",
};

export default function StudioLabPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="h-72 animate-pulse rounded-lg border lg-border bg-surface" />
        </div>
      }
    >
      <LabView />
    </Suspense>
  );
}
