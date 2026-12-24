import type {
  WebhookChaosMode,
  WebhookReceiverKind,
} from "@/server/domain/ledger.types";
import {
  type SignatureVerificationResult,
  verifyWebhookSignature,
} from "@/server/webhooks/hmac";

export interface ReceiverDeliveryInput {
  payload: string;
  signatureHeader: string;
  mode: WebhookChaosMode;
  attemptNumber?: number;
  toleranceSeconds?: number;
  secret?: string;
  /** Bounded simulated timeout duration in ms for sandbox `timeout` mode */
  timeoutSimulationMs?: number;
}

export interface ReceiverDeliveryResult {
  httpStatus: number;
  latencyMs: number;
  outcome: "success" | "http_error" | "timeout" | "signature_rejected";
  signatureVerified: boolean;
  verification: SignatureVerificationResult;
  receiverKind: WebhookReceiverKind;
  receiverLabel: string;
  errorMessage: string | null;
  receivedAt: string;
}

const RECEIVER_LABEL = "Simulated internal receiver";

function roundLatencyMs(elapsedMs: number): number {
  return Math.max(0.05, Number(elapsedMs.toFixed(2)));
}

/**
 * Synchronous internal receiver verification (used for fast deterministic seeding
 * and DLQ replay): parses `LedgerGuard-Signature`, verifies HMAC-SHA256 with
 * `crypto.timingSafeEqual`, checks the 300s replay window, and measures REAL
 * elapsed execution time via `performance.now()`.
 */
export function verifyIncomingWebhookDeliverySync(
  input: ReceiverDeliveryInput
): ReceiverDeliveryResult {
  const started = performance.now();

  const verification = verifyWebhookSignature({
    payload: input.payload,
    signatureHeader: input.signatureHeader,
    secret: input.secret,
    toleranceSeconds: input.toleranceSeconds ?? 300,
  });

  // Also ensure payload parses as valid JSON just like a real webhook consumer
  let jsonValid = true;
  try {
    JSON.parse(input.payload);
  } catch {
    jsonValid = false;
  }

  const receivedAt = new Date().toISOString();

  if (input.mode === "flaky_500") {
    const latencyMs = roundLatencyMs(performance.now() - started);
    return {
      httpStatus: 500,
      latencyMs,
      outcome: "http_error",
      signatureVerified: verification.valid,
      verification,
      receiverKind: "simulated_internal",
      receiverLabel: RECEIVER_LABEL,
      errorMessage:
        "HTTP 500 Simulated internal receiver returned upstream failure.",
      receivedAt,
    };
  }

  if (input.mode === "timeout") {
    const latencyMs = roundLatencyMs(performance.now() - started);
    return {
      httpStatus: 504,
      latencyMs,
      outcome: "timeout",
      signatureVerified: verification.valid,
      verification,
      receiverKind: "simulated_internal",
      receiverLabel: RECEIVER_LABEL,
      errorMessage:
        "HTTP 504 Simulated internal receiver exceeded response deadline.",
      receivedAt,
    };
  }

  if (!verification.valid) {
    const latencyMs = roundLatencyMs(performance.now() - started);
    return {
      httpStatus: 401,
      latencyMs,
      outcome: "signature_rejected",
      signatureVerified: false,
      verification,
      receiverKind: "simulated_internal",
      receiverLabel: RECEIVER_LABEL,
      errorMessage: verification.reason,
      receivedAt,
    };
  }

  if (!jsonValid) {
    const latencyMs = roundLatencyMs(performance.now() - started);
    return {
      httpStatus: 400,
      latencyMs,
      outcome: "http_error",
      signatureVerified: true,
      verification,
      receiverKind: "simulated_internal",
      receiverLabel: RECEIVER_LABEL,
      errorMessage: "HTTP 400 Webhook payload is not valid JSON.",
      receivedAt,
    };
  }

  const latencyMs = roundLatencyMs(performance.now() - started);
  return {
    httpStatus: 200,
    latencyMs,
    outcome: "success",
    signatureVerified: true,
    verification,
    receiverKind: "simulated_internal",
    receiverLabel: RECEIVER_LABEL,
    errorMessage: null,
    receivedAt,
  };
}

/**
 * Async internal loopback/receiver delivery handler.
 * Performs real HMAC-SHA256 verification and measures real elapsed latency with `performance.now()`.
 * For `timeout` mode, waits a bounded sandbox delay so the measured latency reflects real elapsed time.
 */
export async function verifyIncomingWebhookDelivery(
  input: ReceiverDeliveryInput
): Promise<ReceiverDeliveryResult> {
  const started = performance.now();

  if (input.mode === "timeout") {
    const waitMs = input.timeoutSimulationMs ?? 45;
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  const syncResult = verifyIncomingWebhookDeliverySync(input);
  const totalElapsed = roundLatencyMs(performance.now() - started);

  return {
    ...syncResult,
    latencyMs: totalElapsed,
  };
}
