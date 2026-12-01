import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message, 400);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super("NOT_FOUND", message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
  }
}

export class TargetFetchError extends AppError {
  constructor(message: string) {
    super("TARGET_FETCH_ERROR", message, 422);
  }
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.statusCode },
    );
  }

  if (error instanceof ZodError) {
    const first = error.issues[0];
    const field = first?.path?.length ? `${first.path.join(".")}: ` : "";
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: `${field}${first?.message ?? "Invalid request payload"}`,
        },
      },
      { status: 400 },
    );
  }

  const message =
    error instanceof Error ? error.message : "Unexpected internal server error";
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message } },
    { status: 500 },
  );
}

