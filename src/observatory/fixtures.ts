import {
  AdditiveBlending, BoxGeometry, Color, Group, PlaneGeometry, ShaderMaterial,
} from "three";
import type { Material, Object3D } from "three";
import type { Optics } from "./optics.ts";
import { finish, surface } from "./optics.ts";
import { block, cylinder, fillet, graduations, group, HALF, instances, knurl, machine, part, ring, TAU } from "./parts.ts";
import type { Point } from "./parts.ts";

/** Materials and textures that belong to one removable assembly. */
export class Kit {
  #items = new Set<{ dispose(): void }>();
  keep<T extends { dispose(): void }>(item: T): T { this.#items.add(item); return item; }
  dispose() {
    for (const item of this.#items) item.dispose();
    this.#items.clear();
  }

  halo(parent: Object3D, color: number, opacity: number, width: number, height: number, position: Point) {
    const light = this.keep(new ShaderMaterial({
      uniforms: { tint: { value: new Color(color) }, intensity: { value: opacity } },
      vertexShader: surface,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float intensity;
        varying vec2 vUv;
        void main() {
          vec2 p = 2. * vUv - 1.;
          float f = max(0., 1. - dot(p,p));
          gl_FragColor = vec4(tint, f*f*f*intensity);
          ${finish}
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }));
    const mesh = part(parent, new PlaneGeometry(width, height), light, ...position);
    mesh.renderOrder = 6;
    return mesh;
  }
}

/** The lens surround also carries a reference scale. */
export function surround(parent: Group, o: Optics, radius: number, position: Point, arc = TAU) {
  const frame = group(parent, ...position);
  frame.rotation.x = HALF;
  frame.rotation.y = (TAU - arc) / 2;
  const body = group(frame);
  ring(body, o.bronze, radius, 0.126, 0, 0.12, 128, arc);
  ring(body, o.brass, radius, 0.103, 0.067, 0.047, 128, arc);
  ring(body, o.lacquer, radius, 0.071, 0.093, 0.009, 128, arc);
  for (const s of [-1, 1]) fillet(body, o.bright, radius + s * 0.054, 0.011, 0.08, 128, arc);
  fillet(body, o.brass, radius - 0.112, 0.009, 0, 128, arc);
  for (let i = 0; i < 8; i++) {
    const angle = arc * (i + .5) / 8;
    const x = Math.sin(angle), z = Math.cos(angle);
    block(body, o.bright, [0.019, 0.025, 0.16], [x * (radius - .055), 0.078, z * (radius - .055)]).rotation.y = angle;
    cylinder(body, o.steel, 0.022, 0.015, [x * radius, 0.1, z * radius], 8);
  }
  machine(body);
  graduations(frame, o.inlay, radius + .032, .099, 240, .061, .006, arc);
  return frame;
}

/** A sliding vernier with two opposing jaws. Positions are fractions of the full scale. */
export function caliper(parent: Group, o: Optics, pos: Point, width: number, light: Material = o.light) {
  const rack = group(parent, ...pos);
  const base = group(rack);
  block(base, o.bronze, [width + 0.4, 0.101, 0.76], [0, 0.065, 0], 0.042);
  block(base, o.gunmetal, [width + 0.35, 0.16, 0.71], [0, 0.16, 0], 0.05);
  block(base, o.brass, [width + 0.36, 0.036, 0.72], [0, 0.222, 0], 0.015);
  block(base, o.lacquer, [width + .3, .045, .66], [0, .246, 0], .017);
  block(base, o.steel, [width + .28, .061, .115], [0, .267, .169], .012);
  for (const s of [-1, 1]) {
    const x = s * (width / 2 + .081);
    cylinder(base, o.bright, .046, .034, [x, .28, -.238], 8);
    block(base, o.ink, [.058, .012, .011], [x, .295, -.238]).rotation.y = .5;
    cylinder(base, o.brass, .12, .16, [x, .37, .015]).rotation.z = HALF;
    cylinder(base, o.steel, .084, .22, [x, .37, .015]).rotation.z = HALF;
  }
  cylinder(base, o.bronze, .047, width + .16, [0, .37, .015]).rotation.z = HALF;
  machine(base);
  instances(base, new BoxGeometry(), o.inlay, 101, (item, i) => {
    const depth = i % 10 === 0 ? .12 : i % 5 === 0 ? .09 : .055;
    item.position.set(width * (i / 100 - .5), .272, .327 - depth / 2);
    item.scale.set(.009, .009, depth);
  });
  const bar = block(rack, light, [1, .017, .072], [0, .282, -.127]);
  const jaws = [-1, 1].map((s) => {
    const jaw = group(rack);
    block(jaw, o.brass, [.231, .226, .45], [.116 * s, .38, .011], .037);
    block(jaw, o.bronze, [.175, .081, .54], [.088 * s, .307, -.01], .017);
    block(jaw, o.brass, [.147, .411, .12], [.075 * s, .481, -.197], .019);
    block(jaw, o.bright, [.045, .375, .132], [.0225 * s, .503, -.19], .009);
    cylinder(jaw, o.steel, .055, .036, [.107 * s, .492, .042], 12);
    block(jaw, o.ink, [.078, .014, .015], [.107 * s, .511, .042]).rotation.y = -.81;
    machine(jaw);
    return jaw;
  });
  const span = width - .52;
  return {
    rack,
    left: jaws[0]!, right: jaws[1]!,
    set(left: number, right: number) {
      jaws[0]!.position.x = (left - .5) * span;
      jaws[1]!.position.x = (right - .5) * span;
      bar.scale.x = Math.max(.003, (right - left) * span);
      bar.position.x = (left + right - 1) * span / 2;
    },
  };
}

export function slider(parent: Group, o: Optics, where: Point) {
  const knob = group(parent, ...where);
  knob.userData.handle = "probe";
  block(knob, o.gunmetal, [.303, .144, .37], [0, -.074, 0], .036);
  block(knob, o.brass, [.334, .066, .4], [0, -.02, 0], .03);
  cylinder(knob, o.bronze, .143, .19, [0, 0, .138]).rotation.x = HALF;
  cylinder(knob, o.bright, .153, .16, [0, 0, .237]).rotation.x = HALF;
  cylinder(knob, o.lacquer, .105, .17, [0, 0, .238]).rotation.x = HALF;
  cylinder(knob, o.light, .039, .19, [0, 0, .235]).rotation.x = HALF;
  knurl(knob, o.brass, .153, .128, 0, 48).rotation.x = HALF;
  knob.children.at(-1)!.position.z = .237;
  machine(knob);
  return knob;
}
