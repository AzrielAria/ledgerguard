import { type NextRequest, NextResponse } from "next/server";
import type { WebhookChaosMode } from "@/server/domain/ledger.types";
import { AppError, handleApiError } from "@/server/http/errors";
import { verifyIncomingWebhookDelivery } from "@/server/webhooks/receiver";

const ALLOWED_MODES = new Set<WebhookChaosMode>([
  "healthy",
  "flaky_500",
  "timeout",
]);

export async function POST(request: NextRequest) {
  try {
    const signatureHeader =
      request.headers.get("ledgerguard-signature")?.trim() ?? "";
    if (!signatureHeader) {
      throw new AppError(
        "UNAUTHORIZED",
        "Missing LedgerGuard-Signature header.",
        401
      );
    }

    const rawPayload = await request.text();
    if (!rawPayload || rawPayload.length > 50_000) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Webhook payload must be between 1 and 50,000 bytes.",
        422
      );
    }

    const modeParam =
      request.headers.get("x-ledgerguard-chaos-mode") ??
      new URL(request.url).searchParams.get("mode") ??
      "healthy";
    const mode: WebhookChaosMode = ALLOWED_MODES.has(
      modeParam as WebhookChaosMode
    )
      ? (modeParam as WebhookChaosMode)
      : "healthy";

    const result = await verifyIncomingWebhookDelivery({
      payload: rawPayload,
      signatureHeader,
      mode,
    });

    return NextResponse.json(
      { data: result },
      {
        status: result.httpStatus,
        headers: {
          "X-LedgerGuard-Receiver": result.receiverKind,
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
