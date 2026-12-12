/** One step of a verification, in order. Steps hold exact values as strings. */
export interface TraceStep {
  readonly step: string;
  readonly ok: boolean;
  readonly detail: string;
}

/** An append-only list of steps. Checks write to it; the result freezes it. */
export class Trace {
  readonly steps: TraceStep[] = [];

  pass(step: string, detail: string): void {
    this.steps.push({ step, ok: true, detail });
  }

  failStep(step: string, detail: string): void {
    this.steps.push({ step, ok: false, detail });
  }

  /** Record a condition and return it, so a check can branch on it. */
  require(condition: boolean, step: string, detail: string): boolean {
    if (condition) this.pass(step, detail);
    else this.failStep(step, detail);
    return condition;
  }

  freeze(): readonly TraceStep[] {
    return Object.freeze(this.steps.map((s) => Object.freeze({ ...s })));
  }
}
