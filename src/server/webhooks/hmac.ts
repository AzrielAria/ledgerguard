import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_WEBHOOK_SECRET =
  process.env.LEDGERGUARD_WEBHOOK_SECRET?.trim() ||
  "whsec_ledgerguard_sandbox_signing_key_v1";

export function getWebhookSigningSecret(): string {
  return DEFAULT_WEBHOOK_SECRET;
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

export interface SignatureVerificationResult {
  valid: boolean;
  reason: string;
  timestampSeconds: number | null;
  ageSeconds: number | null;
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
  const secret = params.secret ?? getWebhookSigningSecret();
  const tolerance = params.toleranceSeconds ?? 300;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  const parts = params.signatureHeader.split(",").map((part) => part.trim());
  let timestampStr: string | null = null;
  let signatureHex: string | null = null;

  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key === "t") timestampStr = val;
    if (key === "v1") signatureHex = val;
  }

  if (!timestampStr || !signatureHex) {
    return {
      valid: false,
      reason: "Malformed signature header. Expected format: t=<unix>,v1=<hex>.",
      timestampSeconds: null,
      ageSeconds: null,
    };
  }

  const timestamp = Number.parseInt(timestampStr, 10);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return {
      valid: false,
      reason: "Invalid webhook signature timestamp.",
      timestampSeconds: null,
      ageSeconds: null,
    };
  }

  const age = Math.abs(now - timestamp);
  if (age > tolerance) {
    return {
      valid: false,
      reason: `Timestamp outside replay tolerance window (${age}s > ${tolerance}s).`,
      timestampSeconds: timestamp,
      ageSeconds: age,
    };
  }

  const expectedHex = createHmac("sha256", secret)
    .update(`${timestamp}.${params.payload}`, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(signatureHex, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      valid: false,
      reason:
        "HMAC-SHA256 digest mismatch — payload was modified or signed with a different secret.",
      timestampSeconds: timestamp,
      ageSeconds: age,
    };
  }

  return {
    valid: true,
    reason: "Signature verified in constant time within replay tolerance.",
    timestampSeconds: timestamp,
    ageSeconds: age,
  };
}
