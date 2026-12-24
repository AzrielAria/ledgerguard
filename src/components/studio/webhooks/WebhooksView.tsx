"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { recordActivity } from "@/components/studio/hooks/useActivityLog";
import { useLedger } from "@/components/studio/hooks/useLedger";
import {
  EventList,
  type WebhookFilter,
} from "@/components/studio/webhooks/EventList";
import { InspectorDrawer } from "@/components/studio/webhooks/InspectorDrawer";
import { SignatureVerifier } from "@/components/studio/webhooks/SignatureVerifier";
import { useT } from "@/lib/copy";
import type { WebhookEvent } from "@/server/domain/ledger.types";

export function WebhooksView() {
  const t = useT();
  const searchParams = useSearchParams();
  const { snapshot, loading, refresh, resetSandbox, resetting } = useLedger();

  const [filter, setFilter] = useState<WebhookFilter>("all");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [dismissedQueryId, setDismissedQueryId] = useState<string | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const events = snapshot?.webhookEvents ?? [];
  const queryEventId = searchParams.get("event");
  const activeEventId =
    selectedEventId ??
    (queryEventId && queryEventId !== dismissedQueryId ? queryEventId : null);

  const inspectedEvent =
    events.find((ev) => ev.id === activeEventId) ?? null;

  const handleInspect = useCallback(
    (event: WebhookEvent, trigger: HTMLElement | null) => {
      triggerRef.current = trigger;
      setSelectedEventId(event.id);
    },
    []
  );

  const handleRestoreFocus = useCallback(() => {
    triggerRef.current?.focus();
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setSelectedEventId(null);
    if (queryEventId) setDismissedQueryId(queryEventId);
  }, [queryEventId]);

  const handleReplay = useCallback(
    async (eventId: string) => {
      setReplayingId(eventId);
      try {
        const res = await fetch(`/api/v1/webhooks/events/${eventId}/replay`, {
          method: "POST",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        recordActivity({
          kind: "webhook",
          titleKey: "whReplayBtn",
          summary: `${eventId} re-signed and delivered (HTTP 200).`,
          href: `/studio/webhooks?event=${eventId}`,
          statusTone: "ok",
        });
        await refresh();
      } finally {
        setReplayingId(null);
      }
    },
    [refresh]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6">
      <div>
        <h1 className="text-xl font-semibold text-ink sm:text-[28px] sm:leading-tight">
          {t("whPageTitle")}
        </h1>
        <p className="mt-1 text-sm text-muted">{t("whPageSub")}</p>
      </div>

      {loading && !snapshot ? (
        <div
          aria-busy="true"
          aria-label={t("loading")}
          className="h-48 animate-pulse rounded-lg border lg-border bg-surface"
        />
      ) : (
        <>
          <EventList
            events={events}
            filter={filter}
            onFilterChange={setFilter}
            onInspect={handleInspect}
            onReplay={handleReplay}
            replayingId={replayingId}
            onLoadSample={async () => {
              await resetSandbox("sample");
            }}
            resetting={resetting}
          />

          <SignatureVerifier latestEvent={events[0] ?? null} />
        </>
      )}

      {inspectedEvent ? (
        <InspectorDrawer
          key={inspectedEvent.id}
          event={inspectedEvent}
          onClose={handleCloseDrawer}
          onReplay={handleReplay}
          replaying={replayingId === inspectedEvent.id}
          onRestoreFocus={handleRestoreFocus}
        />
      ) : null}
    </div>
  );
}
