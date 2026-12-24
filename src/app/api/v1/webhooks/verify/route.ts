import { type NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/http/errors";
import {
  assertWithinRateLimit,
  getWriteRateLimiter,
} from "@/server/http/rate-limit";
import {
  attachSandboxSessionCookie,
  resolveSandboxSession,
} from "@/server/http/sandbox-session";
import { verifyWebhookSignatureSchema } from "@/server/validators/ledger.validator";
import { verifyWebhookSignature } from "@/server/webhooks/hmac";

export async function POST(request: NextRequest) {
  try {
    const session = resolveSandboxSession(request);
    const limit = assertWithinRateLimit(
      getWriteRateLimiter(),
      `verify:${session.sessionId}`
    );

    const body = await request.json().catch(() => {
      throw new AppError(
        "VALIDATION_ERROR",
        "Malformed JSON request body.",
        400
      );
    });

    const input = verifyWebhookSignatureSchema.parse(body);
    const verdict = verifyWebhookSignature({
      payload: input.payload,
      signatureHeader: input.signatureHeader,
      toleranceSeconds: input.toleranceSeconds,
    });

    const response = NextResponse.json(
      { data: verdict },
      {
        status: 200,
        headers: {
          "X-RateLimit-Remaining": String(limit.remaining),
        },
      }
    );

    return attachSandboxSessionCookie(response, session);
  } catch (error) {
    return handleApiError(error);
  }
}
