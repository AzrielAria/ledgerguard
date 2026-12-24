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
import {
  createTransferSchema,
  idempotencyKeySchema,
} from "@/server/validators/ledger.validator";

export async function POST(request: NextRequest) {
  try {
    const session = resolveSandboxSession(request);
    const limit = assertWithinRateLimit(
      getWriteRateLimiter(),
      `transfers:${session.sessionId}`
    );

    const rawKey = request.headers.get("idempotency-key");
    if (!rawKey) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Missing required Idempotency-Key HTTP header.",
        422
      );
    }

    const idempotencyKey = idempotencyKeySchema.parse(rawKey);
    const body = await request.json().catch(() => {
      throw new AppError(
        "VALIDATION_ERROR",
        "Malformed JSON request body.",
        400
      );
    });

    const input = createTransferSchema.parse(body);
    const result = await session.engine.executeTransfer(input, idempotencyKey);

    const status = result.idempotencyStatus === "created" ? 201 : 200;

    const response = NextResponse.json(
      { data: result },
      {
        status,
        headers: {
          "Idempotency-Key": idempotencyKey,
          "Idempotency-Status": result.idempotencyStatus,
          "X-RateLimit-Remaining": String(limit.remaining),
          ...(status === 201
            ? {
                Location: `/api/v1/transactions/${result.transaction.id}/trace`,
              }
            : {}),
        },
      }
    );

    return attachSandboxSessionCookie(response, session);
  } catch (error) {
    return handleApiError(error);
  }
}
