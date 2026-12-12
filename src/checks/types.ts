import type { JsonObject } from "../exact/lossless-json.ts";
import type { Failure } from "../evidence/result.ts";
import type { CheckKind, Origin, Verdict } from "../evidence/schema.ts";
import type { Trace } from "../evidence/trace.ts";

export interface CheckContext {
  readonly trace: Trace;
  readonly assumptions: Readonly<Record<string, string>>;
  readonly places: number;
}

export interface CheckOutcome {
  readonly verdict: Verdict;
  readonly headline: string;
  readonly values: Record<string, string>;
  readonly display: Record<string, string>;
  readonly failures: Failure[];
}

/** Scope and calibration come from the check kind (code), never from the evidence file. */
export interface CheckLabels {
  readonly arithmetic: string;
  readonly scope: string;
  readonly calibration: string;
}

export interface CheckModule<Input> {
  readonly kind: CheckKind;
  /** Strict reader from the lossless payload. Throws ExactError on malformed input. */
  read(payload: JsonObject): Input;
  run(input: Input, ctx: CheckContext): CheckOutcome;
  /** Labels from code. `origin` is set by the loader; a file cannot choose it. */
  labels(input: Input, origin: Origin): CheckLabels;
}

/** Collects failures; a check ends with check-failed when any exist. */
export class Failures {
  readonly list: Failure[] = [];

  add(code: string, message: string, trace?: Trace): void {
    this.list.push({ code, message });
    trace?.failStep(code, message);
  }

  get any(): boolean {
    return this.list.length > 0;
  }
}

export function checkFailed(headline: string, failures: Failure[], values: Record<string, string> = {}, display: Record<string, string> = {}): CheckOutcome {
  return { verdict: "check-failed", headline, values, display, failures };
}

/** Read an optional assumption. */
export function assumption(ctx: CheckContext, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(ctx.assumptions, key) ? ctx.assumptions[key] : undefined;
}

/** Units text: "1 unit" or "k units". */
export function units(k: bigint): string {
  return k === 1n ? "1 unit" : `${k} units`;
}
