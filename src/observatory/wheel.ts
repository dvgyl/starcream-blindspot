import { CircleGeometry, DoubleSide, ShaderMaterial } from "three";
import type { Group } from "three";
import type { FrameInput } from "../app/instrument.ts";
import { tamperSlot } from "../app/state.ts";
import type { Optics } from "./optics.ts";
import { surface } from "./optics.ts";
import { block, cylinder, fillet, graduations, group, HALF, knurl, machine, part, ring, TAU } from "./parts.ts";

// A fracture grows along primary fissures and secondary forks in the plane
// of the inspection lens. It cannot change a vertex of the measured object.
const fracture = /* glsl */ `
varying vec2 vUv;
varying vec3 vN,vWorld;
uniform float uCrack,uDay;
float hash(float n){return fract(sin(n*127.13+13.21)*41234.18);}
float ridge(float x, float seed){
  float cell=floor(x), u=fract(x);
  return mix(hash(cell+seed),hash(cell+seed+1.),u)-.5;
}
float branch(vec2 p,float seed){
  float d=ridge(p.x*11.,seed)*.045 + ridge(p.x*31.,seed+4.7)*.012;
  float y=p.y-d*smoothstep(0.,.14,p.x);
  float fork=p.x-(.17+.28*hash(seed-2.));
  float side=sign(hash(seed+.71)-.5);
  float dist=abs(y);
  if(fork>0.) dist=min(dist,abs(y-side*(.38*fork+.13*fork*ridge(fork*14.,seed+5.)))+.004*fork);
  float edge=1.-smoothstep(uCrack*1.69-.04,uCrack*1.69+.02,p.x+.16*hash(seed));
  return edge*(.94*exp(-215.*dist)+.4*exp(-38.*dist)) * smoothstep(-.01,.025,p.x);
}
void main(){
  vec2 p=vUv*2.-1.;
  float rim=smoothstep(.91,1.,length(p));
  float glint=.3*pow(1.-abs(dot(normalize(cameraPosition-vWorld),normalize(vN))),3.);
  float reflection=.19*exp(-9.*abs(p.x+p.y*.63-.36));
  vec3 c=vec3(.032,.047,.051)+vec3(.53,.74,.89)*(reflection+glint+rim*.48);
  float light=0.;
  if(uCrack>.001){
    vec2 offset=p-vec2(.35,-.24);
    for(int i=0;i<11;i++){
      float id=float(i);
      float a=(id+.8*hash(id))*0.57119866;
      light+=branch(mat2(cos(a),-sin(a),sin(a),cos(a))*offset,id+1.);
    }
  }
  c=mix(c,vec3(1.,.16,.064),min(1.,light));
  gl_FragColor=vec4(c,mix(.42,.91,uCrack)+min(.56,rim+light+reflection)+.02*uDay);
  #include <colorspace_fragment>
}`;

export function proofWheel(parent: Group, o: Optics) {
  const root = group(parent, 2.72, 0.04, 2.65);
  root.rotation.y = -0.35;
  root.userData.handle = "proof";
  const chassis = group(root);
  block(chassis, o.bronze, [1.92, 0.128, 0.98], [0, 0.06, 0], 0.065);
  block(chassis, o.brass, [1.89, 0.04, 0.9], [0, 0.143, 0], 0.018);
  block(chassis, o.lacquer, [1.7, 0.14, 0.81], [0, 0.212, 0], 0.04);
  for (const s of [-1, 1]) {
    const x = s * 0.74;
    block(chassis, o.brass, [0.15, 0.45, 0.65], [x, 0.46, 0], 0.04);
    cylinder(chassis, o.brass, 0.32, 0.15, [x, 0.653, 0]).rotation.z = HALF;
    cylinder(chassis, o.gunmetal, 0.22, 0.172, [x, 0.653, 0]).rotation.z = HALF;
    cylinder(chassis, o.bright, 0.176, 0.195, [x, 0.653, 0]).rotation.z = HALF;
    cylinder(chassis, o.steel, 0.12, 0.215, [x, 0.653, 0], 6).rotation.z = HALF;
    for (const z of [-0.343, 0.343]) cylinder(chassis, o.steel, 0.044, 0.032, [s * 0.84, 0.176, z], 8);
  }
  cylinder(chassis, o.steel, 0.09, 1.95, [0, 0.653, 0]).rotation.z = HALF;
  machine(chassis);
  const drum = group(root, 0, 0.655, 0);
  drum.rotation.z = -HALF;
  cylinder(drum, o.bronze, 0.354, 1.28, [0, 0, 0]);
  for (const s of [-1, 1]) {
    cylinder(drum, o.brass, 0.395, 0.31, [0, s * 0.414, 0]);
    knurl(drum, o.brass, 0.4, 0.238, s * 0.414, 84);
    for (const y of [0.252, 0.284, 0.554]) fillet(drum, o.bright, 0.386, 0.016, s * y, 64);
  }
  cylinder(drum, o.lacquer, 0.372, 0.473, [0, 0, 0]);
  for (let i = 0; i < 50; i++) {
    const a = i * TAU / 50;
    block(drum, o.inlay, [0.014, i % 5 === 0 ? 0.286 : 0.094, 0.013], [Math.sin(a) * 0.373, -0.035, Math.cos(a) * 0.373]).rotation.y = a;
  }
  machine(drum);
  const lock = group(root, -0.43, 0.98, -0.1);
  cylinder(lock, o.steel, 0.064, 0.42, [0, 0.09, 0]);
  for (let i = 0; i < 7; i++) fillet(lock, o.bronze, 0.094, 0.014, 0.024 * i + 0.044, 16);
  cylinder(lock, o.brass, 0.123, 0.09, [0, 0.32, 0]);
  machine(lock);
  const jam = cylinder(lock, o.red, 0.084, 0.082, [0, -0.06, 0]);
  const loupe = group(root, 0, 1.38, -0.45);
  loupe.rotation.x = -0.16;
  const rim = group(loupe);
  rim.rotation.x = HALF;
  ring(rim, o.bronze, 0.65, 0.094, 0, 0.116, 96);
  ring(rim, o.bright, 0.677, 0.032, 0.06, 0.039, 96);
  ring(rim, o.brass, 0.603, 0.024, 0.057, 0.03, 96);
  fillet(rim, o.bright, 0.592, 0.009, 0.058);
  machine(rim);
  graduations(rim, o.ink, 0.657, 0.063, 120, 0.038, 0.006);
  const crack = { value: 0 };
  const material = o.keep(new ShaderMaterial({
    uniforms: { uCrack: crack, uDay: o.day }, vertexShader: surface, fragmentShader: fracture,
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
  }));
  const glass = part(loupe, new CircleGeometry(0.606, 96), material, 0, 0, 0.043);
  glass.renderOrder = 8;
  const anchor = group(root, 0, 0.35, 0.62);
  let roll = 0;
  let jammed = 0;

  return {
    root, anchor,
    frame(input: FrameInput, dt: number): boolean {
      const slot = tamperSlot(input.app);
      root.visible = slot !== undefined && !input.app.imported;
      if (!root.visible) return false;
      const status = input.app.verdicts[slot!];
      const failure = !!(input.app.tampered && status?.status === "done" && status.result.verdict === "check-failed"
        && status.engines?.consensus !== "mismatch");
      const target = input.app.tampered ? 1 : 0;
      const jamTarget = failure ? 1 : 0;
      const rate = input.instrument.reduced ? 1 : 1 - Math.exp(-13 * dt);
      roll += (target - roll) * rate;
      jammed += (jamTarget - jammed) * rate;
      drum.rotation.order = "ZXY";
      drum.rotation.y = -roll * TAU / 10;
      lock.position.y = 0.975 + 0.27 * Math.sin(Math.PI * roll) + jammed * 0.14;
      jam.visible = jammed > 0.15;
      jam.material = status?.status === "done" && status.engines?.consensus === "matched" ? o.red : o.steel;
      crack.value = jammed;
      loupe.position.set(-jammed * 0.44, 1.32 + jammed * 0.45, -0.42 + jammed * 0.83);
      loupe.scale.setScalar(0.82 + jammed * 1.39);
      anchor.position.set(loupe.position.x * jammed, 0.32 + jammed * 1.45, 0.61);
      return Math.abs(target - roll) + Math.abs(jamTarget - jammed) > 0.002;
    },
  };
}
