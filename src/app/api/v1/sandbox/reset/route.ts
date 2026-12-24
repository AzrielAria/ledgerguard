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
import { resetSandboxSchema } from "@/server/validators/ledger.validator";

export async function POST(request: NextRequest) {
  try {
    const session = resolveSandboxSession(request);
    const limit = assertWithinRateLimit(
      getWriteRateLimiter(),
      `reset:${session.sessionId}`
    );

    const text = await request.text();
    let parsedBody: unknown = {};
    if (text.trim().length > 0) {
      try {
        parsedBody = JSON.parse(text);
      } catch {
        throw new AppError(
          "VALIDATION_ERROR",
          "Malformed JSON request body.",
          400
        );
      }
    }

    const input = resetSandboxSchema.parse(parsedBody);
    session.engine.reset(input.mode === "sample");
    const snapshot = session.engine.getSnapshot(session.sessionId);

    const response = NextResponse.json(
      { data: snapshot },
      {
        status: 200,
        headers: {
          "X-RateLimit-Remaining": String(limit.remaining),
          "Cache-Control": "no-store",
        },
      }
    );

    return attachSandboxSessionCookie(response, session);
  } catch (error) {
    return handleApiError(error);
  }
}
