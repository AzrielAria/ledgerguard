"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

export function EditorialCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="grid gap-6 md:grid-cols-2"
      aria-busy="true"
      aria-label="Loading content"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="border editorial-rule bg-ivory-elevated p-6 sm:p-8"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="h-5 w-24 animate-pulse bg-ivory-surface" />
            <div className="h-4 w-16 animate-pulse bg-ivory-surface" />
          </div>
          <div className="h-7 w-4/5 animate-pulse bg-ivory-surface" />
          <div className="mt-3 space-y-2">
            <div className="h-4 w-full animate-pulse bg-ivory-surface" />
            <div className="h-4 w-5/6 animate-pulse bg-ivory-surface" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EditorialEmptyState(props: {
  kicker: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed editorial-rule bg-ivory-elevated px-6 py-12 text-center sm:px-10">
      <p className="editorial-kicker mb-2">{props.kicker}</p>
      <h3 className="font-serif text-2xl font-normal text-ink">{props.title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
        {props.description}
      </p>
      {props.action ? (
        <div className="mt-6 flex justify-center">{props.action}</div>
      ) : null}
    </div>
  );
}

export function EditorialErrorState(props: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border border-crimson/40 bg-ivory-elevated p-6 sm:p-8"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-crimson"
          aria-hidden="true"
        />
        <div className="flex-1">
          <h3 className="font-serif text-xl font-normal text-ink">
            {props.title ?? "Unable to complete request"}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {props.message}
          </p>
          {props.onRetry ? (
            <button
              type="button"
              onClick={props.onRetry}
              className="touch-target mt-4 inline-flex items-center gap-2 border border-crimson px-4 py-2 font-mono text-xs uppercase tracking-[0.12em] text-crimson transition-colors hover:bg-crimson hover:text-ivory"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
