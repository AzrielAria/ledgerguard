import { connection, type NextRequest, NextResponse } from "next/server";
import { buildAuditLogCsv } from "@/server/http/csv";
import { AppError, handleApiError } from "@/server/http/errors";
import {
  attachSandboxSessionCookie,
  resolveSandboxSession,
} from "@/server/http/sandbox-session";

export async function GET(request: NextRequest) {
  try {
    await connection();
    const session = resolveSandboxSession(request);
    const format =
      new URL(request.url).searchParams.get("format")?.toLowerCase() ?? "json";

    if (format !== "json" && format !== "csv") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Export format must be either 'json' or 'csv'.",
        422
      );
    }

    const auditExport = session.engine.getAuditLogExport(session.sessionId);

    if (format === "csv") {
      const csv = buildAuditLogCsv({
        transactions: auditExport.transactions,
        webhookEvents: auditExport.webhookEvents,
        idempotencyKeys: auditExport.idempotencyKeys,
      });

      const response = new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="ledgerguard-audit-log.csv"',
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      });
      return attachSandboxSessionCookie(response, session);
    }

    const response = new NextResponse(JSON.stringify(auditExport, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="ledgerguard-audit-log.json"',
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    });
    return attachSandboxSessionCookie(response, session);
  } catch (error) {
    return handleApiError(error);
  }
}
