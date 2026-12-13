export const PERIOD = 1000 / 60;

export function clamp(value: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(value, hi));
}

export function ease(t: number): number {
  const x = clamp(t);
  return x * x * x * (10 + x * (6 * x - 15));
}

/** Damped response with a fixed end stop. Keep the jaws in order at zero. */
export function settle(t: number, rebound = .042): number {
  const p = clamp(t);
  const strike = .57;
  if (p < strike) return 1 - Math.cos(Math.PI * .5 * p / strike);
  const tail = (p - strike) / (1 - strike);
  return 1 - rebound * Math.abs(Math.sin(tail * Math.PI * 2)) * (1 - tail) ** 2;
}

/** Use the display clock. Carry fractional time across high-refresh frames
 * and discard accumulated lag when a background tab becomes visible. */
export class FramePacer {
  #due = 0;
  #last = -1;
  #count = 0;
  #misses = 0;
  #good = 0;
  #duration = 0;

  take(now: number): number {
    if (now < this.#due - 0.9) return 0;
    const elapsed = this.#last < 0 ? PERIOD : now - this.#last;
    this.#last = now;
    this.#due = now - this.#due > PERIOD ? now + PERIOD : this.#due + PERIOD;
    if (elapsed < 160) {
      this.#duration += elapsed;
      this.#count++;
      if (elapsed > PERIOD * 1.52) this.#misses++;
    }
    return Math.min(0.05, elapsed / 1000);
  }

  /** Change the pixel budget after sustained load. Keep geometry and data intact. */
  quality(): number {
    if (this.#count < 45) return 1;
    const slow = this.#misses >= 6 || this.#duration > 18.75 * this.#count;
    this.#good = this.#misses < 2 && !slow ? this.#good + 1 : 0;
    this.#count = this.#misses = this.#duration = 0;
    if (slow) return 0.84;
    if (this.#good >= 7) { this.#good = 0; return 1.05; }
    return 1;
  }

  reset(): void {
    this.#due = 0;
    this.#last = -1;
    this.#misses = this.#duration = this.#count = this.#good = 0;
  }
}
