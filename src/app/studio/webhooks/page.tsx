import type { Metadata } from "next";
import { Suspense } from "react";
import { WebhooksView } from "@/components/studio/webhooks/WebhooksView";

export const metadata: Metadata = {
  title: "Webhooks & Signature Inspector",
  description:
    "Inspect HMAC-SHA256 webhook anatomy, test 1-character tampering, and replay Dead-Letter Queue events.",
};

export default function StudioWebhooksPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="h-64 animate-pulse rounded-lg border lg-border bg-surface" />
        </div>
      }
    >
      <WebhooksView />
    </Suspense>
  );
}
