import { type ReactNode, Suspense } from "react";
import { StudioLedgerProvider } from "@/components/studio/hooks/useLedger";
import { AppShell } from "@/components/studio/shared/AppShell";

export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <StudioLedgerProvider>
      <Suspense
        fallback={
          <div className="min-h-screen bg-ground">
            <div className="h-14 border-b lg-border bg-surface" />
          </div>
        }
      >
        <AppShell>{children}</AppShell>
      </Suspense>
    </StudioLedgerProvider>
  );
}
