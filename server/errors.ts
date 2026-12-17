import type { ErrorCode } from "../shared/api.ts";

const STATUS: Partial<Record<ErrorCode, number>> = {
  forbidden_host: 403,
  forbidden_origin: 403,
  not_found: 404,
  disk_full: 507,
  tool_missing: 500,
  export_failed: 500,
  internal: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
    this.statusCode = STATUS[code] ?? 400;
  }
}
