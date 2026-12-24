"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  MinusCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useT } from "@/lib/copy";
import { cn } from "@/lib/utils";

export type BadgeKind =
  | "waiting"
  | "running"
  | "success"
  | "failed"
  | "skipped"
  | "delivered"
  | "dead_letter"
  | "pending"
  | "retrying"
  | "committed"
  | "reversed"
  | "created"
  | "replayed"
  | "replayed-concurrent"
  | "balanced"
  | "unbalanced";

interface StatusBadgeProps {
  kind: BadgeKind;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function StatusBadge({
  kind,
  label,
  compact = false,
  className,
}: StatusBadgeProps) {
  const t = useT();

  const config = (() => {
    switch (kind) {
      case "waiting":
      case "pending":
        return {
          text:
            label ??
            (kind === "waiting" ? t("statusWaiting") : t("statusPending")),
          tone: "border-line bg-surface-subtle text-muted",
          Icon: Circle,
          spin: false,
        };
      case "running":
        return {
          text: label ?? t("statusRunning"),
          tone: "border-primary/30 bg-primary-soft text-primary",
          Icon: Loader2,
          spin: true,
        };
      case "retrying":
        return {
          text: label ?? t("statusRetrying"),
          tone: "border-warn/30 bg-warn-soft text-warn",
          Icon: RefreshCw,
          spin: true,
        };
      case "success":
      case "delivered":
      case "committed":
      case "created":
        return {
          text:
            label ??
            (kind === "delivered"
              ? t("statusDelivered")
              : kind === "committed"
                ? t("statusCommitted")
                : kind === "created"
                  ? t("statusCreated")
                  : t("statusSuccess")),
          tone: "border-credit/30 bg-credit-soft text-credit",
          Icon: CheckCircle2,
          spin: false,
        };
      case "balanced":
        return {
          text: label ?? t("balancedShort"),
          tone: "border-credit/30 bg-credit-soft text-credit",
          Icon: ShieldCheck,
          spin: false,
        };
      case "replayed":
      case "replayed-concurrent":
        return {
          text:
            label ??
            (kind === "replayed-concurrent"
              ? t("statusReplayedConcurrent")
              : t("statusReplayed")),
          tone: "border-primary/30 bg-primary-soft text-primary",
          Icon: RefreshCw,
          spin: false,
        };
      case "dead_letter":
        return {
          text: label ?? t("statusDeadLetter"),
          tone: "border-warn/35 bg-warn-soft text-warn",
          Icon: AlertTriangle,
          spin: false,
        };
      case "failed":
      case "reversed":
        return {
          text:
            label ??
            (kind === "reversed" ? t("statusReversed") : t("statusFailed")),
          tone: "border-debit/35 bg-debit-soft text-debit",
          Icon: XCircle,
          spin: false,
        };
      case "unbalanced":
        return {
          text: label ?? t("unbalancedShort", { delta: "≠0" }),
          tone: "border-debit/35 bg-debit-soft text-debit",
          Icon: ShieldAlert,
          spin: false,
        };
      case "skipped":
        return {
          text: label ?? t("statusSkipped"),
          tone: "border-line bg-surface-subtle text-muted",
          Icon: MinusCircle,
          spin: false,
        };
    }
  })();

  const Icon = config.Icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded border font-medium whitespace-nowrap",
        compact ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs",
        config.tone,
        className
      )}
    >
      <Icon
        className={cn("h-3.5 w-3.5 shrink-0", config.spin && "animate-spin")}
        aria-hidden="true"
      />
      <span>{config.text}</span>
    </span>
  );
}
