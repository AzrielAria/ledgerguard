import { connection, type NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/server/http/errors";
import {
  attachSandboxSessionCookie,
  resolveSandboxSession,
} from "@/server/http/sandbox-session";

export async function GET(request: NextRequest) {
  try {
    await connection();
    const session = resolveSandboxSession(request);
    const snapshot = session.engine.getSnapshot(session.sessionId);

    const response = NextResponse.json(
      { data: snapshot },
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
