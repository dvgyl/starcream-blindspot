import {
  ConeGeometry, DoubleSide, Group, MeshBasicMaterial, SphereGeometry,
} from "three";
import type { FrameInput } from "../app/instrument.ts";
import type { PulsarView, TablesView } from "../app/views.ts";
import { blades, span, streams, xAt, zero } from "./blades.ts";
import type { Apparatus } from "./carriage.ts";
import { tracks } from "./carriage.ts";
import { caliper, Kit, slider, surround } from "./fixtures.ts";
import { clamp, ease } from "./motion.ts";
import type { Optics } from "./optics.ts";
import { ball, block, cylinder, fillet, graduations, group, HALF, machine, part, ring, rod, TAU } from "./parts.ts";

/** A separate orrery illustrates a pulse travelling past the companion. */
function timing(root: Group, o: Optics, kit: Kit) {
  const plinth = group(root, -2.71, .01, -1.57);
  const orbit = group(plinth, 0, 1.33, 0);
  const base = group(plinth);
  cylinder(base, o.bronze, .98, .11, [0, .06, 0], 96);
  cylinder(base, o.lacquer, .948, .158, [0, .166, 0], 96);
  ring(base, o.brass, .904, .105, .279, .066);
  ring(base, o.bright, .937, .021, .203, .027);
  ring(base, o.bronze, .87, .16, .336, .061);
  for (let i = 0; i < 6; i++) {
    const angle = TAU * i / 6;
    const x = .853 * Math.sin(angle), z = .853 * Math.cos(angle);
    cylinder(base, o.brass, .033, .88, [x, .756, z], 12);
    cylinder(base, o.steel, .056, .136, [x, .425, z], 12);
  }
  ring(base, o.brass, .858, .042, 1.19, .05);
  ring(base, o.light, .822, .016, .372, .01);
  machine(base);
  graduations(plinth, o.ink, .944, .314, 96, .069);
  part(plinth, new SphereGeometry(.862, 48, 24, 0, TAU, 0, HALF), o.lens, 0, 1.19, 0).renderOrder = 5;
  cylinder(plinth, o.lens, .86, .826, [0, .779, 0]).renderOrder = 5;
  ball(plinth, o.brass, .073, [0, 2.066, 0]);
  orbit.rotation.set(.41, .47, -.37);
  fillet(orbit, o.inlay, .654, .008, 0);
  fillet(orbit, o.brass, .322, .008, 0);
  const binary = group(orbit);
  const pulsar = group(binary, -.219, 0, 0);
  pulsar.rotation.z = -.32;
  ball(pulsar, kit.keep(new MeshBasicMaterial({ color: 0xd6f5ff })), .118, [0, 0, 0]);
  const beam = kit.keep(new MeshBasicMaterial({ color: 0x9adaff, transparent: true, opacity: .55, side: DoubleSide, depthWrite: false }));
  for (const s of [-1, 1]) {
    const trail = part(pulsar, new ConeGeometry(.076, .594, 24, 1, true), beam, 0, s * .305, 0);
    if (s > 0) trail.rotation.z = Math.PI;
    cylinder(pulsar, o.inlay, .006, .57, [0, s * .29, 0], 6);
  }
  ball(binary, o.brass, .169, [.654, 0, 0]);
  kit.halo(binary, 0x98deff, .9, 1.26, 1.26, [-.219, 0, 0]);
  kit.halo(binary, 0xffab4c, .48, .98, .98, [.654, 0, 0]);
  return {
    base: plinth, mark: group(plinth, 0, 2.24, 0),
    set(t: number) {
      binary.rotation.y = -.64 + .29 * Math.sin(t * .42);
      beam.opacity = .33 + .24 * Math.cos(t * 3.4);
    },
  };
}

function cutPrism(root: Group, o: Optics, kit: Kit) {
  const mount = slider(root, o, [0, .615, 1.044]);
  const probe = group(mount);
  const glass = block(probe, o.glass, [.16, 1, .42], [0, .5, -.35], .045);
  const frame = group(probe);
  for (const x of [-.079, .079]) {
    rod(frame, o.brass, .009, [x, 0, -.144], [x, 1, -.144], 6);
  }
  rod(frame, o.light, .005, [0, 0, -.127], [0, 1, -.127], 6);
  machine(frame, false);
  const cap = group(probe, 0, 1, -.35);
  block(cap, o.brass, [.196, .042, .465], [0, 0, 0], .016);
  block(cap, o.light, [.028, .047, .477], [0, 0, 0]);
  machine(cap);
  const flare = kit.halo(cap, 0xffc36c, .78, .98, .49, [0, .018, .23]);
  return {
    mount,
    set(pos: number, h: number) {
      mount.position.x = xAt(pos);
      const high = .12 + h;
      frame.scale.y = high;
      cap.position.y = high;
      glass.scale.y = high;
      glass.position.y = high * .5;
      flare.rotation.x = -.4;
    },
  };
}

export function transport(root: Group, o: Optics, input: FrameInput, view: PulsarView | TablesView): Apparatus {
  const kit = new Kit();
  tracks(root, o);
  const pulsar = view.chamber === "pulsar";
  const grid = pulsar ? view.grid : view.x;
  const max = pulsar ? Math.max(...view.released, ...view.stages.flatMap(s => s.weights)) : Math.max(...view.a, ...view.b);
  const heights = (row: readonly number[]) => row.map(w => .006 + (w / (max || 1)) * (pulsar ? 2.33 : 2.51));
  const a = heights(pulsar ? view.released : view.a);
  const selected = (f: FrameInput) => heights(pulsar ? view.stages.find((s) => s.id === f.app.pulsarStage)!.weights : view.b);
  let b = selected(input);
  const blue = 0x36a7c6, honey = 0xe98b24;
  const rows = group(root);
  const back = blades(rows, o, kit, { heights: a, z: -.49, tint: blue, clear: .17, layer: 2 });
  const front = blades(rows, o, kit, { heights: b, z: .487, tint: honey, clear: .54, layer: 3 });
  const bandOptions = { bands: true, bounds: view.cells, grid, clear: .8, layer: 4 };
  const behind = blades(rows, o, kit, { ...bandOptions, heights: a, z: -.49, tint: blue });
  const ahead = blades(rows, o, kit, { ...bandOptions, heights: b, z: .487, tint: honey });
  const ribbons = streams(rows, o, kit);
  const orrery = pulsar ? timing(root, o, kit) : undefined;
  const surroundRadius = pulsar ? 2.45 : 2.67;
  const hoop = surround(root, o, surroundRadius, [.075, .59, -1.04], Math.PI * 1.107);
  hoop.rotation.x = HALF - .134;
  const mounts = group(root);
  for (const s of [-1, 1]) {
    const x = s * surroundRadius + .075;
    cylinder(mounts, o.bronze, .159, .3, [x, .175, -.99]);
    cylinder(mounts, o.brass, .128, .55, [x, .355, -.99]);
    cylinder(mounts, o.bright, .16, .105, [x, .595, -1.01]).rotation.x = HALF;
    cylinder(mounts, o.steel, .095, .15, [x, .595, -1.01], 8).rotation.x = HALF;
  }
  machine(mounts);
  const pool = kit.halo(root, 0xffc26d, .14, 6.97, 2.0, [0, .54, .61]);
  pool.rotation.x = -1.48;
  kit.halo(root, 0x68bdff, .14, 6.6, 4.52, [-.11, 1.68, -.92]);
  kit.halo(root, 0xffae44, .099, 4.92, 2.65, [.21, 1.38, .22]);
  const prism = cutPrism(root, o, kit);
  const min = group(root, -span / 2, zero, 1.044);
  const maxPos = group(root, span / 2, zero, 1.044);
  const gauge = caliper(root, o, [pulsar ? -.85 : 0, 0, 2.08], pulsar ? 3.31 : 4.19);
  const pin = group(gauge.rack, 0, .198, .49);
  const cuts = group(root);
  const boundary = block(cuts, o.light, [.02, .018, 1.54], [0, .48, 0]);
  const region = block(cuts, o.amber, [1, .018, 1.61], [0, .47, 0]);
  const tray = group(root, 0, .117, 1.517);
  if (!pulsar) {
    block(tray, o.gunmetal, [6.37, .127, .68], [0, 0, 0], .042);
    block(tray, o.lacquer, [6.22, .081, .51], [0, .068, 0], .032);
    for (const s of [-1, 1]) block(tray, o.brass, [6.29, .055, .057], [0, .077, s * .287], .016);
    machine(tray);
  }
  let current = input;
  let progress = 1;
  let fraction = input.instrument.probe;
  let cells = Number(input.app.cellMovement);
  let models: ReturnType<typeof blades>[] = [];
  let spread = 1, start = 1, target = 1;
  let open = 0;
  let snappedEnd = -4;
  const update = (f: FrameInput) => {
    if (f.app.pulsarStage !== current.app.pulsarStage) {
      b = selected(f);
      front.set(b);
      ahead.set(b);
    }
    if (orrery) orrery.base.visible = f.instrument.inspecting;
    const common = pulsar && f.instrument.common;
    if (common && !models.length) {
      for (const [i, model] of view.models.entries()) {
        for (const [j, w] of [model.pdfM1, model.marginal].entries()) {
          models.push(blades(root, o, kit, {
            heights: heights(w), z: -.79 + i * .64 + j * .26,
            tint: [0x68d7fc, 0x77e5b4, 0xffae43][i]!, clear: j ? .95 : .81, layer: 2 + i,
          }));
        }
      }
    }
    for (const layer of models) layer.mesh.visible = common;
    rows.visible = !common;
    const v = f.app.verdicts[common ? "detail" : "primary"];
    const verified = v?.status === "done" && v.engines?.consensus !== "mismatch" ? v : undefined;
    const value = verified?.result.display[common ? "common_minimum_percent_lower" : "unmatched_percent_lower"];
    if (value !== undefined) {
      const next = clamp(Number(value) / (pulsar ? 4.1623859519 : 16));
      if (target !== next) {
        start = spread; progress = 0; target = next;
      }
    }
    ribbons.update(verified?.diagram, a, b, .487);
    const source = pulsar ? (common ? view.commonCut : view.hallCut).sourceNodes : undefined;
    cuts.visible = !!source && (common || f.app.pulsarStage === "official") && Math.round(f.instrument.probe * 499) === source[0];
    if (cuts.visible && source) {
      const left = xAt(source[0] / 499);
      snappedEnd = xAt(source[1] / 499);
      boundary.position.x = snappedEnd;
      region.scale.x = snappedEnd - left;
      region.position.x = (left + snappedEnd) * .5;
    } else snappedEnd = -4;
    current = f;
  };
  return {
    root, ...(orrery ? { subject: orrery.mark } : {}), probe: pin, rail: [min, maxPos],
    sync: update,
    frame(dt, t) {
      const { reduced, probe, common } = current.instrument;
      const speed = reduced ? 1 : 1 - Math.exp(-dt * 23);
      const moving = Math.abs(probe - fraction) > .0001 || progress < 1 || open < 1;
      fraction += (probe - fraction) * speed;
      cells += (Number(current.app.cellMovement) - cells) * (reduced ? 1 : 1 - Math.exp(-dt * 11));
      const x = grid.length === 1 ? 0 : xAt(fraction);
      for (const row of [back, front, behind, ahead, ...models]) row.frame(dt, reduced, x, snappedEnd, cells);
      const index = Math.round(fraction * (grid.length - 1));
      const h = Math.max(a[index]!, b[index]!, .42);
      prism.set(grid.length === 1 ? .5 : fraction, Math.min(h, 2.64));
      progress = reduced ? 1 : clamp(progress + dt / .55);
      spread = start + (target - start) * ease(progress);
      gauge.set(.5 - spread * .5, .5 + spread * .5);
      ribbons.frame(reduced, cells > .3 || current.app.pulsarStage === "mass-transfer");
      orrery?.set(t);
      open = reduced ? 1 : clamp(open + dt / .79);
      if (!pulsar) {
        tray.position.z = 1.47 + (1 - ease(open)) * .48;
        rows.scale.y = .001 + .999 * ease(open);
      }
      if (common) for (const layer of models) layer.mesh.scale.z = .68;
      return moving;
    },
    dispose() { kit.dispose(); },
  };
}
