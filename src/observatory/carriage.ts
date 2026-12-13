import { BoxGeometry, Group } from "three";
import type { Object3D } from "three";
import type { FrameInput } from "../app/instrument.ts";
import type { Optics } from "./optics.ts";
import { block, cylinder, fillet, group, HALF, instances, knurl, machine } from "./parts.ts";

export interface Apparatus {
  readonly root: Group;
  readonly threshold?: Object3D;
  readonly subject?: Object3D;
  readonly probe?: Object3D;
  readonly rail?: [Object3D, Object3D];
  sync(input: FrameInput): void;
  enter?(): void;
  drag?(index: number, position: number | undefined): void;
  frame(dt: number, t: number): boolean;
  dispose?(): void;
}

export type Builder = (root: Group, optics: Optics, input: FrameInput) => Apparatus;

/** The same optical rails carry each of the four instruments. */
export function carriage(): Group {
  return new Group();
}

export function tracks(root: Group, o: Optics, width = 7.35): Group {
  const base = group(root);
  block(base, o.bronze, [width, 0.13, 2.03], [0, 0.101, 0], 0.058);
  block(base, o.gunmetal, [width - 0.07, 0.27, 2.0], [0, 0.249, 0], 0.057);
  block(base, o.brass, [width - 0.028, 0.055, 2.025], [0, 0.339, 0], 0.021);
  block(base, o.lacquer, [width - 0.155, 0.08, 1.88], [0, 0.398, 0], 0.032);
  for (const z of [-0.88, -0.11, 0.11, 0.88]) {
    block(base, o.brass, [width - 0.17, 0.06, 0.069], [0, 0.45, z], 0.021);
  }
  for (const s of [-1, 1]) {
    const x = s * (width / 2 - 0.25);
    for (const z of [-0.65, 0.65]) {
      cylinder(base, o.brass, 0.31, 0.08, [x, 0.054, z]);
      cylinder(base, o.bronze, 0.23, 0.25, [x, 0.157, z]);
      cylinder(base, o.bright, 0.073, 0.04, [x, 0.526, z], 16);
      block(base, o.ink, [0.104, 0.009, 0.015], [x, 0.547, z]).rotation.y = s * 0.78;
    }
    block(base, o.brass, [0.25, 0.16, 1.93], [x, 0.436, 0], 0.036);
    const adjust = group(root, x + s * 0.36, 0.32, 0);
    adjust.rotation.z = HALF;
    cylinder(adjust, o.steel, 0.1, 0.66, [0, 0, 0]);
    cylinder(adjust, o.brass, 0.225, 0.24, [0, -s * 0.12, 0]);
    knurl(adjust, o.bronze, 0.225, 0.144, -s * 0.12, 54);
    fillet(adjust, o.bright, 0.194, 0.015, -s * 0.241, 44);
    machine(adjust);
    adjust.userData.handle = "step";
    adjust.userData.direction = s;
  }
  machine(base);
  instances(base, new BoxGeometry(), o.inlay, 201, (item, i) => {
    const length = i % 10 === 0 ? 0.102 : i % 5 === 0 ? 0.067 : 0.033;
    item.scale.set(0.007, length, 0.008);
    item.position.set((i / 200 - 0.5) * (width - 0.66), 0.302 - length / 2, 1.001);
  });
  return base;
}
