import type { ErrorCode } from "../shared/api.ts";

const STATUS: Partial<Record<ErrorCode, number>> = {
  forbidden_host: 403,
  forbidden_origin: 403,
  not_found: 404,
  disk_full: 507,
  tool_missing: 500,
  export_failed: 500,
  revision_conflict: 409,
  nothing_to_undo: 409,
  whisper_unavailable: 500,
  transcribe_failed: 500,
  provider_failed: 502,
  matte_failed: 500,
  image_too_big: 413,
  unsupported_image: 415,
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

/** La respuesta del agente llegó, pero no sirve. Es lo único por lo que se le pide corregirse. */
export class BadAnswer extends AppError {
  constructor(message: string) {
    super("provider_failed", message);
  }
}
