import type { Journey } from "./journey.ts";
import type { Observations } from "./observations.ts";
import type { AppState, ChamberId, ChamberView } from "./state.ts";

/** Controls that change the drawing without editing the evidence. */
export interface Instrument {
  readonly space: boolean;
  readonly daylight: boolean;
  readonly reduced: boolean;
  readonly probe: number;
  readonly common: boolean;
  readonly inspecting: boolean;
  readonly slope: 0 | 2 | 1;
  readonly bracket: "fixed" | "variable";
  readonly star: "heavy" | "star14";
}

export interface FrameInput {
  readonly prologue?: boolean;
  readonly journey?: Journey;
  readonly app: AppState;
  readonly view: ChamberView | undefined;
  readonly observations: Observations | undefined;
  readonly instrument: Instrument;
}

export interface ObservatoryActions {
  inspect(fraction: number): void;
  select(chamber: ChamberId): void;
  proof(): void;
  token(index: number, to?: number): void;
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
  readonly threshold: HTMLElement;
  readonly wheel: HTMLElement;
  readonly subject: HTMLElement;
  readonly probe: HTMLElement;
}
