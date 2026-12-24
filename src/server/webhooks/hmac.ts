import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/server/http/errors";

export const SANDBOX_FALLBACK_WEBHOOK_SECRET =
  "whsec_ledgerguard_sandbox_signing_key_v1";

export interface WebhookSecretInfo {
  secret: string;
  isSandboxSecret: boolean;
  source: "environment" | "sandbox_fallback";
}

/**
 * Resolves the active HMAC signing secret honestly.
 * - Uses `LEDGERGUARD_WEBHOOK_SECRET` whenever configured.
 * - Rejects fallback if `LEDGERGUARD_STRICT_SECRET === "true"`, or in production
 *   when `LEDGERGUARD_ALLOW_SANDBOX_SECRET === "false"`.
 * - Otherwise permits the labeled sandbox secret so public portfolio sandboxes work
 *   while transparently surfacing `isSandboxSecret: true` to the UI and API.
 */
export function getWebhookSecretInfo(): WebhookSecretInfo {
  const configured = process.env.LEDGERGUARD_WEBHOOK_SECRET?.trim();
  if (configured) {
    return {
      secret: configured,
      isSandboxSecret: false,
      source: "environment",
    };
  }

  const strictSecret = process.env.LEDGERGUARD_STRICT_SECRET === "true";
  const allowSandboxInProd =
    process.env.LEDGERGUARD_ALLOW_SANDBOX_SECRET !== "false";

  if (
    strictSecret ||
    (process.env.NODE_ENV === "production" && !allowSandboxInProd)
  ) {
    throw new AppError(
      "INTERNAL_ERROR",
      "LEDGERGUARD_WEBHOOK_SECRET is required when strict secret mode is enabled.",
      500
    );
  }

  return {
    secret: SANDBOX_FALLBACK_WEBHOOK_SECRET,
    isSandboxSecret: true,
    source: "sandbox_fallback",
  };
}

export function getWebhookSigningSecret(): string {
  return getWebhookSecretInfo().secret;
}

export function isUsingSandboxWebhookSecret(): boolean {
  return getWebhookSecretInfo().isSandboxSecret;
}

export interface ParsedSignatureHeader {
  timestampRaw: string | null;
  timestampSeconds: number | null;
  v1Hex: string | null;
}

export function parseSignatureHeader(
  signatureHeader: string
): ParsedSignatureHeader {
  const parts = signatureHeader.split(",").map((part) => part.trim());
  let timestampRaw: string | null = null;
  let v1Hex: string | null = null;

  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key === "t") timestampRaw = val;
    if (key === "v1") v1Hex = val;
  }

  const parsedTs =
    timestampRaw && /^\d+$/.test(timestampRaw)
      ? Number.parseInt(timestampRaw, 10)
      : null;

  return {
    timestampRaw,
    timestampSeconds:
      parsedTs !== null && Number.isFinite(parsedTs) && parsedTs > 0
        ? parsedTs
        : null,
    v1Hex,
  };
}

/**
 * Computes a Stripe-style HMAC-SHA256 webhook signature header:
 * `t=<unix_seconds>,v1=<hex_digest>`
 * Signing `timestamp + "." + payload` prevents replay attacks across timestamps.
 */
export function signWebhookPayload(
  payload: string,
  secret = getWebhookSigningSecret(),
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const signedContent = `${timestampSeconds}.${payload}`;
  const digest = createHmac("sha256", secret)
    .update(signedContent, "utf8")
    .digest("hex");

  return `t=${timestampSeconds},v1=${digest}`;
}

export type SignatureErrorCode =
  | "malformed"
  | "invalid_timestamp"
  | "expired"
  | "mismatch";

export interface SignatureVerificationResult {
  valid: boolean;
  reason: string;
  errorCode?: SignatureErrorCode;
  timestampSeconds: number | null;
  v1Hex: string | null;
  ageSeconds: number | null;
  toleranceSeconds: number;
  isSandboxSecret: boolean;
}

/**
 * Constant-time HMAC-SHA256 signature & replay-window verification.
 * Uses `crypto.timingSafeEqual` to eliminate timing side-channel leaks.
 */
export function verifyWebhookSignature(params: {
  payload: string;
  signatureHeader: string;
  secret?: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): SignatureVerificationResult {
  const secretInfo =
    params.secret !== undefined
      ? { secret: params.secret, isSandboxSecret: false }
      : getWebhookSecretInfo();
  const tolerance = params.toleranceSeconds ?? 300;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  const parsed = parseSignatureHeader(params.signatureHeader);

  if (!parsed.timestampRaw || !parsed.v1Hex) {
    return {
      valid: false,
      errorCode: "malformed",
      reason: "Malformed signature header. Expected format: t=<unix>,v1=<hex>.",
      timestampSeconds: null,
      v1Hex: parsed.v1Hex,
      ageSeconds: null,
      toleranceSeconds: tolerance,
      isSandboxSecret: secretInfo.isSandboxSecret,
    };
  }

  if (parsed.timestampSeconds === null) {
    return {
      valid: false,
      errorCode: "invalid_timestamp",
      reason: "Invalid webhook signature timestamp.",
      timestampSeconds: null,
      v1Hex: parsed.v1Hex,
      ageSeconds: null,
      toleranceSeconds: tolerance,
      isSandboxSecret: secretInfo.isSandboxSecret,
    };
  }

  const age = Math.abs(now - parsed.timestampSeconds);
  if (age > tolerance) {
    return {
      valid: false,
      errorCode: "expired",
      reason: `Timestamp outside replay tolerance window (${age}s > ${tolerance}s).`,
      timestampSeconds: parsed.timestampSeconds,
      v1Hex: parsed.v1Hex,
      ageSeconds: age,
      toleranceSeconds: tolerance,
      isSandboxSecret: secretInfo.isSandboxSecret,
    };
  }

  const expectedHex = createHmac("sha256", secretInfo.secret)
    .update(`${parsed.timestampSeconds}.${params.payload}`, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(parsed.v1Hex, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      valid: false,
      errorCode: "mismatch",
      reason:
        "HMAC-SHA256 digest mismatch — payload was modified or signed with a different secret.",
      timestampSeconds: parsed.timestampSeconds,
      v1Hex: parsed.v1Hex,
      ageSeconds: age,
      toleranceSeconds: tolerance,
      isSandboxSecret: secretInfo.isSandboxSecret,
    };
  }

  return {
    valid: true,
    reason: "Signature verified in constant time within replay tolerance.",
    timestampSeconds: parsed.timestampSeconds,
    v1Hex: parsed.v1Hex,
    ageSeconds: age,
    toleranceSeconds: tolerance,
    isSandboxSecret: secretInfo.isSandboxSecret,
  };
}
