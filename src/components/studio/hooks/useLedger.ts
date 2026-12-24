"use client";

import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { recordActivity } from "@/components/studio/hooks/useActivityLog";
import type { LedgerSnapshot } from "@/server/ledger/engine";

interface StudioLedgerContextValue {
  snapshot: LedgerSnapshot | null;
  loading: boolean;
  error: string | null;
  resetting: boolean;
  lastBalanceDeltas: Record<string, number>;
  refresh: () => Promise<LedgerSnapshot | null>;
  resetSandbox: (mode: "sample" | "empty") => Promise<boolean>;
  markBalanceDeltas: (deltas: Record<string, number>) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  activityOpen: boolean;
  setActivityOpen: (open: boolean) => void;
  resetDialogOpen: boolean;
  setResetDialogOpen: (open: boolean) => void;
}

const StudioLedgerContext = createContext<StudioLedgerContextValue | null>(
  null
);

export function StudioLedgerProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<LedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [lastBalanceDeltas, setLastBalanceDeltas] = useState<
    Record<string, number>
  >({});

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const fetchSnapshot = useCallback(async (): Promise<LedgerSnapshot | null> => {
    try {
      const res = await fetch("/api/v1/ledger", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data: LedgerSnapshot };
      setSnapshot(json.data);
      setError(null);
      return json.data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const res = await fetch("/api/v1/ledger", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data: LedgerSnapshot };
        if (!active) return;
        setSnapshot(json.data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Network error");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const resetSandbox = useCallback(
    async (mode: "sample" | "empty"): Promise<boolean> => {
      setResetting(true);
      try {
        const res = await fetch("/api/v1/sandbox/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data: LedgerSnapshot };
        setSnapshot(json.data);
        setLastBalanceDeltas({});
        setError(null);
        recordActivity({
          kind: "sandbox",
          titleKey: mode === "sample" ? "resetModeSample" : "resetModeEmpty",
          summary:
            mode === "sample"
              ? "Session sandbox restored with 2 sample transfers."
              : "Session sandbox reset to 0 transactions.",
          href: "/studio",
          statusTone: "ok",
        });
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Reset failed");
        return false;
      } finally {
        setResetting(false);
      }
    },
    []
  );

  const markBalanceDeltas = useCallback((deltas: Record<string, number>) => {
    setLastBalanceDeltas(deltas);
  }, []);

  const value = useMemo<StudioLedgerContextValue>(
    () => ({
      snapshot,
      loading,
      error,
      resetting,
      lastBalanceDeltas,
      refresh: fetchSnapshot,
      resetSandbox,
      markBalanceDeltas,
      commandPaletteOpen,
      setCommandPaletteOpen,
      activityOpen,
      setActivityOpen,
      resetDialogOpen,
      setResetDialogOpen,
    }),
    [
      snapshot,
      loading,
      error,
      resetting,
      lastBalanceDeltas,
      fetchSnapshot,
      resetSandbox,
      markBalanceDeltas,
      commandPaletteOpen,
      activityOpen,
      resetDialogOpen,
    ]
  );

  return createElement(StudioLedgerContext.Provider, { value }, children);
}

export function useLedger(): StudioLedgerContextValue {
  const ctx = useContext(StudioLedgerContext);
  if (!ctx) {
    throw new Error("useLedger must be used inside StudioLedgerProvider");
  }
  return ctx;
}
