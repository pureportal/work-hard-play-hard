import { os } from "@orpc/server";
import { ApiError, type ApiContext, type ErrorCode } from "@pureportal/api";

const API_ERROR_CODES: Readonly<Record<number, ErrorCode>> = {
  400: "invalid_input",
  401: "conflict",
  403: "forbidden",
  409: "conflict",
  429: "rate_limited",
};

export class IntegrationError extends Error {
  constructor(readonly code: string, message: string, readonly status: number, readonly retryAfter?: number) {
    super(message);
    this.name = new.target.name;
  }
}

export const integrationErrors = os.$context<ApiContext>().middleware(async ({ context, next }) => {
  try {
    return await next();
  } catch (error) {
    if (!(error instanceof IntegrationError)) throw error;
    if (error.retryAfter) context.resHeaders?.set("retry-after", String(error.retryAfter));
    throw new ApiError(API_ERROR_CODES[error.status] ?? "unavailable", error.message, { reason: error.code.toLowerCase() });
  }
});
