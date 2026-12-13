import { expect, it } from "vitest";
import { ease, FramePacer, settle } from "../../src/observatory/motion.ts";

it.each([60, 90, 120, 144, 165, 240])("caps a %i Hz display at 60 draws per second", (rate) => {
  const clock = new FramePacer();
  let rendered = 0;
  for (let i = 0; i < rate * 10; i++) if (clock.take(i * 1000 / rate)) rendered++;
  expect(rendered).toBe(600);
});

it("limits a long gap and drops the backlog", () => {
  const clock = new FramePacer();
  clock.take(100);
  expect(clock.take(8100)).toBeLessThanOrEqual(0.05);
  expect(clock.take(8101)).toBe(0);
});

it("lowers the drawing resolution after slow frames", () => {
  const clock = new FramePacer();
  for (let i = 0; i < 60; i++) clock.take(i * 28);
  expect(clock.quality()).toBeLessThan(1);
});

it("starts and ends the arm movement at rest", () => {
  expect(ease(0.001)).toBeLessThan(1e-7);
  expect(1 - ease(0.999)).toBeLessThan(1e-7);
});

it("keeps the calipers inside the scale when they close and rebound", () => {
  expect(settle(-.5)).toBe(0);
  expect(settle(.57)).toBe(1);
  expect(settle(.68)).toBeLessThan(1);
  expect(settle(1)).toBe(1);
  for (let i = 0; i <= 100; i++) {
    const fraction = settle(i / 100, .096);
    expect(fraction).toBeGreaterThanOrEqual(0);
    expect(fraction).toBeLessThanOrEqual(1);
  }
});
