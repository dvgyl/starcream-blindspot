import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, ShaderMaterial } from "three";
import type { Group } from "three";
import type { Kit } from "./fixtures.ts";
import { finish, surface } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { part } from "./parts.ts";

export type Profile = readonly (readonly [number, number, number])[];

/** Build the two broad faces, the base and the polished upper edge from
 * successive sample pairs (horizontal position, lower and upper height). */
function extrude(profile: Profile, depth: number, pleat: number) {
  const xyz: number[] = [], uv: number[] = [], indices: number[] = [];
  const add = (x: number, y: number, z: number, side: number, edge: number) => {
    xyz.push(x, y, z);
    uv.push(side, edge);
  };
  for (let i = 0; i < profile.length; i++) {
    const [x, lo, hi] = profile[i]!;
    const d = depth * .5 + (i % 2 === 0 ? pleat : -pleat);
    add(x, lo, d, 0, 0);
    add(x, hi, d, 0, 1);
    add(x, hi, -d, 1, 1);
    add(x, lo, -d, 1, 0);
    if (!i) continue;
    for (let s = 0; s < 4; s++) {
      const j = 4 * i + s;
      const k = 4 * i + (s + 1) % 4;
      indices.push(j - 4, j, k, j - 4, k, k - 4);
    }
  }
  const k = 4 * (profile.length - 1);
  indices.push(0, 1, 2, 0, 2, 3, k, k+2, k+1, k, k+3, k+2);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function ribbon(parent: Group, o: Optics, kit: Kit, color: number, depth: number, z: number, pleat = 0) {
  const scan = { value: -10 }, pulse = { value: -10 };
  const material = kit.keep(new ShaderMaterial({
    uniforms: { tint: { value: new Color(color) }, t: o.time, day: o.day, scan, pulse },
    vertexShader: surface,
    fragmentShader: /* glsl */ `
      uniform vec3 tint;
      uniform float day,t,scan,pulse;
      varying vec2 vUv; varying vec3 vN,vWorld;
      void main() {
        vec3 n = normalize(vN);
        vec3 view = normalize(cameraPosition-vWorld);
        float f = .035 + .965 * pow(clamp(1.-abs(dot(n,view)),0.,1.),3.);
        float light = pow(max(0.,dot(reflect(-view,n),normalize(vec3(.56,.46,.69)))),8.);
        float y = vUv.y;
        float x = vWorld.x;
        float fold = pow(abs(cos(vWorld.x*2.71+vWorld.y*.75)),8.);
        float grain = abs(cos(x*135.+vWorld.y*.61));
        float rim = 1.-smoothstep(.002,.024+fwidth(y)*.79,1.-y);
        float edge = rim * (1.-smoothstep(0.,.1,min(vUv.x,1.-vUv.x)));
        float cursor = exp(-13.*abs(scan-x));
        float glint = .48+.52*cos(x*4.69+vWorld.y*.6-.44*t);
        vec3 c = tint * (.12 + .35*y*y + .2*fold + .07*grain + .27*day);
        c += vec3(.56,.69,.73) * (.29*f + .16*light);
        c += rim * (tint * (.3+.51*glint) + vec3(.09,.1,.1));
        c += (cursor*.81 + edge*.56) * (tint*1.5 + vec3(.28,.17,.067));
        float wake = exp(-abs(x-pulse)*mix(3.8,16.,step(pulse,x)));
        c += vec3(2.72,1.36,.29)*wake*(.08+.8*rim+.25*y*y);
        c += vec3(.8,.71,.54) * pow(max(.0,light),6.);
        gl_FragColor = vec4(c, min(1.,.47 + .28*y + .24*rim + .12*f + cursor*.34));
        ${finish}
      }`,
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
  }));
  const mesh = part(parent, new BufferGeometry(), material, 0, 0, z);
  mesh.renderOrder = 3;
  return {
    mesh, scan, pulse,
    set(profile: Profile) {
      mesh.geometry.dispose();
      mesh.geometry = extrude(profile, depth, pleat);
    },
  };
}
