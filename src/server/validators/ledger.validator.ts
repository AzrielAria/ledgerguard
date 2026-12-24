import { z } from "zod";

export const createTransferSchema = z
  .object({
    sourceAccountId: z.string().trim().min(1).max(80),
    destinationAccountId: z.string().trim().min(1).max(80),
    amountMinor: z
      .number()
      .int("Amount must be an integer in minor units (cents).")
      .min(100, "Minimum transfer is 100 cents ($1.00).")
      .max(10_000_000, "Maximum sandbox transfer is $100,000.00."),
    description: z
      .string()
      .trim()
      .min(3, "Description must be at least 3 characters.")
      .max(200, "Description must be at most 200 characters."),
    webhookMode: z
      .enum(["healthy", "flaky_500", "timeout"])
      .optional()
      .default("healthy"),
  })
  .strict()
  .refine((data) => data.sourceAccountId !== data.destinationAccountId, {
    message: "Source and destination accounts must be different.",
    path: ["destinationAccountId"],
  });

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency-Key header must be at least 8 characters.")
  .max(128, "Idempotency-Key header must be at most 128 characters.")
  .regex(
    /^[a-zA-Z0-9._:-]+$/,
    "Idempotency-Key may only contain alphanumeric characters, dots, underscores, colons, or hyphens."
  );

export const verifyWebhookSignatureSchema = z
  .object({
    payload: z.string().min(2).max(50_000),
    signatureHeader: z.string().trim().min(10).max(512),
    toleranceSeconds: z.number().int().min(1).max(3600).optional().default(300),
  })
  .strict();

export const resetSandboxSchema = z
  .object({
    mode: z.enum(["sample", "empty"]).optional().default("sample"),
  })
  .strict();

export const transactionListQuerySchema = z.object({
  status: z
    .enum(["all", "committed", "reversed", "delivered", "dead_letter", "replayed"])
    .optional()
    .default("all"),
  q: z.string().trim().max(120).optional().default(""),
});

export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type VerifyWebhookSignatureInput = z.infer<
  typeof verifyWebhookSignatureSchema
>;
export type ResetSandboxInput = z.infer<typeof resetSandboxSchema>;
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;
