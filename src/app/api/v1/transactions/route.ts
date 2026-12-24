import { connection, type NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/server/http/errors";
import {
  attachSandboxSessionCookie,
  resolveSandboxSession,
} from "@/server/http/sandbox-session";
import { transactionListQuerySchema } from "@/server/validators/ledger.validator";

export async function GET(request: NextRequest) {
  try {
    await connection();
    const session = resolveSandboxSession(request);
    const { searchParams } = new URL(request.url);

    const parsed = transactionListQuerySchema.parse({
      status: searchParams.get("status") ?? undefined,
      q: searchParams.get("q") ?? undefined,
    });

    const transactions = session.engine.listTransactions({
      status: parsed.status,
      q: parsed.q,
    });
    const analytics = session.engine.getAnalytics();

    const response = NextResponse.json(
      {
        data: {
          transactions,
          total: transactions.length,
          analytics,
        },
      },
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
