import type { Metadata } from "next";
import { LedgerStudioClient } from "@/components/studio/ledger-studio-client";

export const metadata: Metadata = {
  title: "Chaos Studio",
  description:
    "Live interactive simulator for double-entry ledger accounting, concurrent Idempotency-Key protection, HMAC-SHA256 verification, and Dead-Letter Queue replay.",
};

export default function StudioPage() {
  return <LedgerStudioClient />;
}
