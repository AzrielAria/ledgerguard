import { NextResponse } from "next/server";
import { getServerEnv, isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  const env = getServerEnv();

  return NextResponse.json(
    {
      status: "ok",
      service: "ledgerguard",
      version: "1.0.0",
      capabilities: {
        supabaseConnected: isSupabaseConfigured(),
        doubleEntryInvariant: "integer-minor-units-zero-sum",
        idempotencyGuard: "promise-coalesced-sha256-fingerprint",
        webhookSigning: "hmac-sha256-timing-safe",
        sandboxMode: env.KRONIK_DEMO_MODE,
      },
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
