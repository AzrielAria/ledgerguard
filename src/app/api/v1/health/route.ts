import { connection, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { handleApiError } from "@/server/http/errors";
import { getWebhookSecretInfo } from "@/server/webhooks/hmac";

export async function GET() {
  try {
    await connection();
    const secretInfo = getWebhookSecretInfo();

    return NextResponse.json(
      {
        status: "ok",
        service: "ledgerguard",
        version: "2.0.0",
        capabilities: {
          supabaseConnected: isSupabaseConfigured(),
          storageMode: "session-memory-parity",
          perSessionIsolation: "httpOnly-cookie-lru-100",
          doubleEntryInvariant: "integer-minor-units-zero-sum",
          idempotencyGuard: "promise-coalesced-sha256-fingerprint",
          webhookSigning: "hmac-sha256-timing-safe",
          webhookReceiver: "simulated-internal-hmac-verified",
          isSandboxSecret: secretInfo.isSandboxSecret,
        },
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
