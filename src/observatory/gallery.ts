import { AdditiveBlending, BoxGeometry, CylinderGeometry, PlaneGeometry, ShaderMaterial } from "three";
import type { Group } from "three";
import { finish, surface } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { block, cylinder, fillet, graduations, group, HALF, instances, machine, part, ring } from "./parts.ts";

/** The rear gallery stays behind the bench throughout the camera orbit. */
export function gallery(room: Group, o: Optics) {
  const deck = group(room);
  for (const r of [8.2, 11.7, 15.6]) {
    const y = -1.4 - (r - 8.2) * .29;
    const track = group(deck);
    track.rotation.y = HALF;
    ring(track, o.gunmetal, r, .82, y, .59, 144, Math.PI);
    ring(track, o.bronze, r - .42, .1, y, .46, 144, Math.PI);
    for (const dy of [-.21,.25,.33]) fillet(track, o.brass, r - .46, .038, y + dy, 144, Math.PI).rotation.z = -HALF;
    ring(track, o.inlay, r - .39, .021, y + .3, .018, 144, Math.PI);
    machine(track, false);
    graduations(track, o.inlay, r + .09, y + .3, 360, .4, .013, Math.PI);
  }

  const opening = group(room, 0, -4.36, -6.82);
  opening.rotation.x = HALF;
  const arch = group(opening);
  arch.rotation.y = HALF;
  for (const r of [8.67,9.45]) {
    ring(arch, o.bronze, r, .34, 0, .42, 160, Math.PI);
    ring(arch, o.lacquer, r, .28, .21, .055, 160, Math.PI);
    for (const d of [-.16,.16]) ring(arch, o.brass, r + d, .055, .24, .087, 160, Math.PI);
    ring(arch, o.inlay, r - .12, .012, .244, .012, 160, Math.PI);
    graduations(arch, o.inlay, r + .096, .247, 300, .19, .012, Math.PI);
  }
  for (let i = 0; i <= 24; ++i) {
    const a = HALF + i * Math.PI / 24;
    const x = Math.sin(a), z = Math.cos(a);
    block(arch, o.gunmetal, [.19, .44, 1.21], [9.06*x, 0, 9.06*z]).rotation.y = a;
    block(arch, o.brass, [.091,.077,1.21], [9.06*x,.25,9.06*z]).rotation.y = a;
    cylinder(arch, o.bronze, .152, .085, [9.06*x,.305,9.06*z], 16);
    cylinder(arch, o.inlay, .041, .091, [9.06*x,.312,9.06*z], 12);
  }
  machine(arch,false);

  const index = group(opening);
  const dial = group(index, 0, .39, -9.06);
  cylinder(dial, o.bronze, .204, .104, [0,0,0]);
  cylinder(dial, o.light, .114, .118, [0,0,0]);
  ring(dial,o.brass,.154,.048,.081,.048,48);
  for (const d of [-1,1]) block(dial,o.bright,[.035,.061,.39],[0,0,d*.31]);
  machine(dial,false);
  const glint = part(dial,new PlaneGeometry(1.72,1.72),o.glow(0xffb856,.63),0,.153,0);
  glint.rotation.x = -HALF;

  const n = 9;
  const colonnade = group(room);
  for (const [r,y,h,mat] of [[.31,-2.05,2.45,o.gunmetal],[.154,2.8,10,o.bronze],[.24,1.1,.14,o.brass],
    [.22,1.52,.05,o.inlay],[.22,5.6,.12,o.brass]] as const) {
    instances(colonnade, new CylinderGeometry(r,r,h,12), mat,n,(p,i) => {
      const a = HALF + i * Math.PI / (n - 1);
      p.position.set(15.6 * Math.sin(a),y,15.6 * Math.cos(a));
    });
  }
  instances(colonnade,new BoxGeometry(.044,10,.074),o.inlay,n,(p,i)=>{
    const a = HALF + i * Math.PI / (n - 1);
    p.position.set(15.27 * Math.sin(a),2.8,15.27 * Math.cos(a));
    p.rotation.y = a;
  });
  const shaft = o.keep(new ShaderMaterial({
    uniforms: { t: o.time, day: o.day }, vertexShader: surface,
    fragmentShader: /* glsl */ `
      uniform float t,day;
      varying vec2 vUv;
      void main() {
        float v = vUv.y;
        float x = (vUv.x-.5)/(1.15-.74*v);
        float grain = .68+.23*sin(x*108.+.4*t)+.09*sin(x*274.-.3*t);
        float fall = exp(-abs(x)*9.) + .44*exp(-abs(x-.19)*44.) + .28*exp(-abs(x+.125)*62.);
        float light = fall*grain*smoothstep(0.,.86,v)*(1.-smoothstep(.85,1.,v));
        gl_FragColor = vec4(vec3(1.,.66,.29),light*(.32+.14*day));
        ${finish}
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }));
  for (const x of [-6.9,4.7,8.3]) {
    const beam = part(room, new PlaneGeometry(5,12),shaft,x,1.46,-4.4);
    beam.rotation.z = -.61;
  }
  return (t:number) => {
    index.rotation.y = .89*Math.cos(t*.23+.73);
    glint.scale.setScalar(.91+.19*Math.sin(t*2.4));
  };
}
