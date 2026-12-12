/**
 * The single error type of the exact core. Every rejection has a stable
 * machine code and, when known, the JSON path of the bad value.
 */
export class ExactError extends Error {
  readonly code: string;
  readonly path: string;

  constructor(code: string, message: string, path = "") {
    super(path === "" ? message : `${path}: ${message}`);
    this.name = "ExactError";
    this.code = code;
    this.path = path;
  }
}

export function fail(code: string, message: string, path = ""): never {
  throw new ExactError(code, message, path);
}
