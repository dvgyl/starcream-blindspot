import type { AppState, ChamberId, ChamberView } from "./state.ts";

/** Controls that change the drawing without editing the evidence. */
export interface Instrument {
  readonly daylight: boolean;
  readonly reduced: boolean;
  readonly probe: number;
  readonly common: boolean;
  readonly slope: 0 | 2 | 1;
  readonly bracket: "fixed" | "variable";
  readonly star: "heavy" | "star14";
}

export interface FrameInput {
  readonly app: AppState;
  readonly view: ChamberView | undefined;
  readonly instrument: Instrument;
}

export interface ObservatoryActions {
  inspect(fraction: number): void;
  select(chamber: ChamberId): void;
  proof(): void;
  step(direction: number): void;
  lost(reason: string): void;
}

export interface Observatory {
  update(input: FrameInput): void;
  zoom(amount: number): void;
  reset(): void;
  dispose(): void;
}

export interface Anchors {
  readonly wheel: HTMLElement;
  readonly subject: HTMLElement;
  readonly probe: HTMLElement;
}
