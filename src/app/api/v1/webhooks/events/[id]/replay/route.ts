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

interface RouteParams {
  params: Promise<{ id: string }>;
}

const EVENT_ID_PATTERN = /^evt_[a-f0-9]{12}$/;

export async function POST(request: NextRequest, context: RouteParams) {
  try {
    const session = resolveSandboxSession(request);
    const limit = assertWithinRateLimit(
      getWriteRateLimiter(),
      `replay:${session.sessionId}`
    );

    const { id } = await context.params;
    if (!EVENT_ID_PATTERN.test(id)) {
      throw new AppError("VALIDATION_ERROR", "Invalid webhook event ID.", 422);
    }

    const replayed = session.engine.replayDeadLetterWebhook(id);

    const response = NextResponse.json(
      { data: replayed },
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
