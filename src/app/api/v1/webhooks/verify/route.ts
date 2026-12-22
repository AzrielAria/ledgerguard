import { type NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/http/errors";
import { verifyWebhookSignatureSchema } from "@/server/validators/ledger.validator";
import { verifyWebhookSignature } from "@/server/webhooks/hmac";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", "Malformed JSON request body.", 400);
    });

    const input = verifyWebhookSignatureSchema.parse(body);
    const verdict = verifyWebhookSignature({
      payload: input.payload,
      signatureHeader: input.signatureHeader,
      toleranceSeconds: input.toleranceSeconds,
    });

    return NextResponse.json({ data: verdict }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
