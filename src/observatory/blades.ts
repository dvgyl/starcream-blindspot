import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute,
  Points, ShaderMaterial,
} from "three";
import type { Group } from "three";
import type { FlowDiagram } from "../worker/diagram.ts";
import type { Kit } from "./fixtures.ts";
import { ease } from "./motion.ts";
import { finish } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { at, instances } from "./parts.ts";

const face = /* glsl */ `
  varying vec3 world, normalWorld;
  varying vec2 coord;
  varying float level, ordinal, baseline;
  uniform float day, t, prism, cut, cells, thin, clearGlass, band;
  uniform vec3 tint;
  uniform float highlight;
  void main(){
    vec3 eye = normalize(cameraPosition - world);
    vec3 n = normalize(normalWorld);
    vec3 v = reflect(-eye, n);
    float fresnel = .045 + .955 * pow(1.-clamp(abs(dot(eye,n)),0.,1.), 4.);
    float atTop = step(.95,n.y);
    float y = mix(coord.y,1.,atTop);
    float x = world.x;
    float h = world.y;
    float seed = fract(ordinal * .6180339887);
    float bevel = 1.-smoothstep(.004, .025+fwidth(coord.x)*.27, min(coord.x,1.-coord.x));
    float grain = .88 + .12*cos(ordinal*2.09);
    float refraction = .6+.4*cos(h*2.4 + x*1.87 + v.x + .84*sin(.71*t+x));
    float lines = pow(max(0.,sin(x*3.8+h*.67+v.x*5.)),18.);
    float reflection = .11 + .42*refraction + .36*lines;
    float b = .019 + .56*y*y + .19*pow(1.-y,6.);
    float edge = max(atTop, 1.-smoothstep(.0,.008+fwidth(y)*1.4,1.-y));
    float beam = exp(-22.*abs(x-prism));
    float side = abs(n.x);
    float flint = smoothstep(.97,.999,cos(.82*t + ordinal*5.13));
    float rim = .43*side + .33*bevel + fresnel*.47;
    float strip = pow(max(0.,sin(1.8*x-.72*h+v.x*1.6-.55*t)),8.);
    vec3 spectrum = mix(vec3(.35,.65,1.),vec3(1.,.81,.51),seed);
    float connected = smoothstep(prism-.025,prism+.025,x)*(1.-smoothstep(cut-.025,cut+.025,x));
    vec3 color = tint * b * grain * (.32+.75*reflection + .34*connected) * (1.+.27*day);
    color += spectrum*(.032*rim + .023*strip) + .013*refraction;
    color += tint * (.44*strip*rim + .085*refraction);
    color += (tint*1.05 + vec3(.28,.19,.106)) * edge * (.31+.89*lines+flint*.6);
    color += (vec3(.91,.66,.3) + tint*.55) * beam * (.24+edge*.49);
    color += (tint*.44 + vec3(.012,.048,.061)) * (1.-smoothstep(.0,.021,y));
    float alpha = mix(.71,.38,clearGlass) + .23*edge + .17*rim + .08*beam;
    if (band>.5) {
      color = tint*(.23+edge+.33*bevel) + .082;
      alpha = (edge*.32+.13*bevel+.09)*cells;
    }
    float body = smoothstep(.006,.19,level);
    float fold = fract(.13*ordinal + sin(ordinal*2.63)*.014);
    color *= (.4+.58*body)*(.61+.56*fold);
    color += vec3(.013,.024,.032)*refraction;
    if (baseline > 0.) {
      float delta = level*y - baseline;
      float crest = smoothstep(-.018,.028,delta) * step(233.,ordinal) * step(ordinal,457.);
      color = mix(color, vec3(2.1,.16,.018) + vec3(.9,.17,.03)*edge, crest * highlight);
      float outline = 1.-smoothstep(.006,.018+fwidth(delta),abs(delta));
      color = mix(color,vec3(.03,1.14,2.3),outline*.95);
      alpha += crest*.3*highlight;
    }
    gl_FragColor = vec4(color,clamp(alpha * mix(1., .94, thin)*(.34 + .66*body),.0,1.));
    ${finish}
  }`;

const blade = /* glsl */ `
  attribute float weight, previous, indexOfCell, referenceHeight;
  uniform float phase, growth;
  varying vec3 world, normalWorld;
  varying vec2 coord;
  varying float level, ordinal, baseline;
  void main() {
    vec3 q = position;
    float delay = .44 * clamp(instanceMatrix[3].x / 6.35 + .5,0.,1.);
    float u = smoothstep(delay,delay+.56,phase);
    float height = mix(previous,weight,u) * mix(1.,u,growth);
    height *= 1. + .19*sin(3.14159*u);
    q.y = (q.y + .5) * height;
    vec4 p = modelMatrix * instanceMatrix * vec4(q,1.);
    world = p.xyz;
    normalWorld = mat3(modelMatrix)*mat3(instanceMatrix)*normal;
    coord = uv;
    level = height;
    ordinal = indexOfCell;
    baseline = referenceHeight;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;

export const span = 6.35;
export const xAt = (fraction: number) => span * (fraction - .5);
export const zero = .476;

export function blades(parent: Group, o: Optics, kit: Kit, options: {
  reference?: readonly number[]; heights: readonly number[]; z: number; tint: number; clear: number; bands?: boolean; layer?: number;
  bounds?: { lower: readonly number[]; upper: readonly number[] }; grid?: readonly number[];
}) {
  const { heights, z, tint, clear, bands, bounds, grid } = options;
  const count = heights.length;
  const dense = count > 120;
  const dx = span / Math.max(1, count - 1);
  const bar = new BoxGeometry();
  const current = new InstancedBufferAttribute(Float32Array.from(heights), 1);
  const previous = new InstancedBufferAttribute(Float32Array.from(heights), 1);
  bar.setAttribute("referenceHeight", new InstancedBufferAttribute(options.reference ? Float32Array.from(options.reference) : new Float32Array(count), 1));
  bar.setAttribute("weight", current);
  bar.setAttribute("previous", previous);
  bar.setAttribute("indexOfCell", new InstancedBufferAttribute(Float32Array.from(heights, (_,i) => i), 1));
  const u = {
    tint: { value: new Color(tint) }, day: o.day, t: o.time,
    prism: { value: 0 }, cut: { value: 0 }, cells: { value: 0 },
    clearGlass: { value: clear }, thin: { value: dense ? 1 : 0 }, phase: { value: 1 }, growth: { value: 0 },
    highlight: { value: 0 }, band: { value: bands ? 1 : 0 },
  };
  const mat = kit.keep(new ShaderMaterial({
    vertexShader: blade, fragmentShader: face, transparent: true, depthWrite: false, uniforms: u,
  }));
  const mesh = instances(parent, bar, mat, count, (item, i) => {
    const center = count === 1 ? 0 : xAt(i / (count - 1));
    let left = center - .5 * dx, right = center + .5 * dx;
    if (bands && grid && bounds && count > 1) {
      // The bench uses one position per index. Project the closed endpoints
      // into the neighboring index intervals, even for an irregular grid.
      const x = grid[i]!;
      const a = i ? (x - bounds.lower[i]!) / (x - grid[i-1]!) : 0;
      const b = i < count - 1 ? (bounds.upper[i]! - x) / (grid[i+1]! - x) : 0;
      left = center - dx * (Number.isFinite(a) ? a : .5);
      right = center + dx * (Number.isFinite(b) ? b : .5);
    }
    const width = bands ? right - left : Math.min(.64, dx * (dense ? .91 : .64));
    item.position.set(bands ? (left + right) / 2 : center, zero, z);
    item.scale.set(width, 1, bands ? .79 : dense ? .29 : .43);
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = options.layer ?? 1;
  let travel = 1;
  return {
    mesh,
    highlight(value: number) { u.highlight.value = value; },
    grow() {
      u.growth.value = 1;
      travel = 0;
    },
    set(next: readonly number[]) {
      u.growth.value = 0;
      for (let i = 0; i < count; ++i) {
        const from = previous.getX(i);
        previous.setX(i, from + (current.getX(i) - from) * u.phase.value);
        current.setX(i, next[i]!);
      }
      previous.needsUpdate = current.needsUpdate = true;
      travel = 0;
    },
    frame(dt: number, reduced: boolean, prism: number, end: number, cells: number) {
      travel = reduced ? 1 : Math.min(1, travel + dt / (u.growth.value ? 1.67 : 1.07));
      u.phase.value = ease(travel);
      u.prism.value = prism;
      u.cut.value = end;
      u.cells.value = cells;
      if (bands) mesh.visible = cells > .002;
    },
  };
}

/** Draw only paths with a positive transported weight. Each point moves from
 * the measured source height to its matched destination height. */
export function streams(parent: Group, o: Optics, kit: Kit) {
  const u = { t: o.time, start: { value: 0 }, strength: { value: 0 } };
  const mat = kit.keep(new ShaderMaterial({
    uniforms: u, depthWrite: false, transparent: true, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 destination;
      attribute vec3 setting;
      varying float gain;
      uniform float t,start,strength;
      void main() {
        float a = fract((t-start)*(.73+setting.y*.42)+setting.x);
        vec3 p = mix(position,destination,a);
        p.y += sin(a*3.141593)*(.22+.59*setting.z);
        vec4 view = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*view;
        gl_PointSize = max(1.6, (39.+45.*setting.z)/(-view.z));
        float surge = pow(.5+.5*cos(position.x*4.3-4.8*t),6.);
        gain = strength * (.29+.71*setting.z) * sin(a*3.141593) * (.54+1.8*surge);
      }`,
    fragmentShader: /* glsl */ `
      varying float gain;
      void main(){
        float d = length(2.*gl_PointCoord-1.);
        gl_FragColor = vec4(vec3(2.1,.73,.065),gain*(1.-smoothstep(.02,1.,d)));
        ${finish}
      }`,
  }));
  const points = at(parent, new Points(new BufferGeometry(), mat));
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 7;
  let last: FlowDiagram | undefined;
  return {
    update(diagram: FlowDiagram | undefined, a: readonly number[], b: readonly number[], front: number) {
      if (diagram === last) return;
      last = diagram;
      points.visible = !!diagram;
      if (!diagram) return;
      const src = [], dest = [], attr = [];
      const { flows } = diagram;
      for (let i = 0; i < flows.length; i += 3) {
        const from = flows[i]!, to = flows[i+1]!, amount = flows[i+2]!;
        if (amount < .000002) continue;
        const atNode = (index: number) => a.length > 1 ? xAt(index / (a.length - 1)) : 0;
        const power = Math.min(1, Math.sqrt(amount * 85));
        const count = Math.max(1, Math.ceil(amount * 500));
        for (let j = 0; j < count; j++) {
          src.push(atNode(from), zero + a[from]!, -front);
          dest.push(atNode(to), zero + b[to]!, front);
          attr.push((j / count + i * .30901699) % 1, ((i + j) * .7134) % 1, power);
        }
      }
      points.geometry.dispose();
      points.geometry = new BufferGeometry();
      points.geometry.setAttribute("position", new Float32BufferAttribute(src, 3));
      points.geometry.setAttribute("destination", new Float32BufferAttribute(dest, 3));
      points.geometry.setAttribute("setting", new Float32BufferAttribute(attr, 3));
      u.start.value = o.time.value;
    },
    frame(reduced: boolean, show: boolean) {
      const age = o.time.value - u.start.value;
      u.strength.value = (show ? .67 : .045) + (reduced ? 0 : .4 * Math.exp(-age * 1.4));
    },
  };
}
