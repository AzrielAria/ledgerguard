import { connection, type NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/http/errors";
import {
  attachSandboxSessionCookie,
  resolveSandboxSession,
} from "@/server/http/sandbox-session";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const TX_ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;

export async function GET(request: NextRequest, context: RouteParams) {
  try {
    await connection();
    const session = resolveSandboxSession(request);
    const { id } = await context.params;

    if (!TX_ID_PATTERN.test(id)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid transaction ID format.",
        422
      );
    }

    const trace = session.engine.getTransactionTrace(id);
    if (!trace) {
      throw new AppError(
        "NOT_FOUND",
        "Transaction trace not found in your sandbox session.",
        404
      );
    }

    const response = NextResponse.json(
      { data: trace },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );

    return attachSandboxSessionCookie(response, session);
  } catch (error) {
    return handleApiError(error);
  }
}
