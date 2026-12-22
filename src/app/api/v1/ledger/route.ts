import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/server/http/errors";
import { getLedgerEngine } from "@/server/ledger/engine";

export async function GET() {
  try {
    await connection();
    const snapshot = getLedgerEngine().getSnapshot();
    return NextResponse.json(
      { data: snapshot },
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
