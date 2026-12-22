import { type NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/http/errors";
import { getLedgerEngine } from "@/server/ledger/engine";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const EVENT_ID_PATTERN = /^evt_[a-f0-9]{12}$/;

export async function POST(_request: NextRequest, context: RouteParams) {
  try {
    const { id } = await context.params;
    if (!EVENT_ID_PATTERN.test(id)) {
      throw new AppError("VALIDATION_ERROR", "Invalid webhook event ID.", 422);
    }

    const replayed = getLedgerEngine().replayDeadLetterWebhook(id);
    return NextResponse.json({ data: replayed }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
