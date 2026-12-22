import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function jsonError(
  code: ErrorCode,
  message: string,
  statusCode: number,
  details?: unknown
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status: statusCode }
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof ZodError) {
    return jsonError(
      "VALIDATION_ERROR",
      "Request payload or query parameters failed validation.",
      422,
      error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }))
    );
  }

  if (error instanceof AppError) {
    return jsonError(
      error.code,
      error.message,
      error.statusCode,
      error.details
    );
  }

  // Never leak stack traces or internal database details in production
  if (process.env.NODE_ENV !== "production") {
    console.error("[API_ERROR]", error);
  }

  return jsonError(
    "INTERNAL_ERROR",
    "An unexpected internal error occurred.",
    500
  );
}
