import { type NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/http/errors";
import { getLedgerEngine } from "@/server/ledger/engine";
import {
  createTransferSchema,
  idempotencyKeySchema,
} from "@/server/validators/ledger.validator";

export async function POST(request: NextRequest) {
  try {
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
      throw new AppError("VALIDATION_ERROR", "Malformed JSON request body.", 400);
    });

    const input = createTransferSchema.parse(body);
    const result = await getLedgerEngine().executeTransfer(input, idempotencyKey);

    const status = result.idempotencyStatus === "created" ? 201 : 200;

    return NextResponse.json(
      { data: result },
      {
        status,
        headers: {
          "Idempotency-Key": idempotencyKey,
          "Idempotency-Status": result.idempotencyStatus,
          ...(status === 201
            ? { Location: `/api/v1/transfers/${result.transaction.id}` }
            : {}),
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
