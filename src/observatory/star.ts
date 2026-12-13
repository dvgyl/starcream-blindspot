import {
  AdditiveBlending, BackSide, CircleGeometry, DataTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, RGBAFormat, ShaderMaterial, SphereGeometry,
} from "three";
import type { Group } from "three";
import type { Columns, ProfileColumn } from "../app/views.ts";
import type { Kit } from "./fixtures.ts";
import { clamp } from "./motion.ts";
import { finish } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { ball, group, part } from "./parts.ts";

type Profile = Columns<ProfileColumn>;
const samples = 512;
export const perKm = .098;

/** Resample the archived radial columns at equal physical distances.
 * The fourth channel is the normalized radius. These are display units. */
export function textureData(profile: Profile) {
  const data = new Uint16Array(samples * 4);
  const radius = profile.r_km.at(-1)!;
  let upper = 1;
  for (let i = 0; i < samples; i++) {
    const r = radius * i / (samples - 1);
    while (upper < profile.r_km.length - 1 && r > profile.r_km[upper]!) upper++;
    const dr = profile.r_km[upper]! - profile.r_km[upper-1]!;
    const u = clamp((r - profile.r_km[upper-1]!) / dr);
    const mix = (column: readonly number[]) => (1-u) * column[upper-1]! + u * column[upper]!;
    data[i*4] = DataUtils.toHalfFloat(mix(profile.P_MeV_fm3)/269);
    data[i*4+1] = DataUtils.toHalfFloat(mix(profile.eps_MeV_fm3)/1050);
    data[i*4+2] = DataUtils.toHalfFloat(mix(profile.m_Msun)/2.1);
    data[i*4+3] = DataUtils.toHalfFloat(r/radius);
  }
  return data;
}

const stellarVertex = /* glsl */ `
  varying vec3 world,n,local;
  varying vec2 coord;
  void main() {
    local = position;
    coord = uv;
    vec4 p = modelMatrix * vec4(position, 1.);
    world = p.xyz;
    n = normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;

const plasma = /* glsl */ `
  varying vec3 world,n,local;
  varying vec2 coord;
  uniform sampler2D profile;
  uniform float cut,face,day,t;
  float hash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.zyx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
          mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
          mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  float turbulence(vec3 p) {
    float f=0.;
    for(int i=0;i<4;i++){
      f+=abs(noise(p)-.5)/exp2(float(i));
      p = p.yzx*2.12 + vec3(3.3,-2.7,1.5);
    }
    return f;
  }
  void main(){
    vec3 normal = normalize(n);
    vec3 eye = normalize(cameraPosition-world);
    float rim = pow(1.-clamp(abs(dot(normal,eye)),0.,1.),3.);
    vec3 c;
    if(face<.5) {
      if(local.z > cut) discard;
      vec3 q=normalize(local);
      float spin = t*.21;
      q.xz = mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q.xz;
      float a = turbulence(q*4.36 + vec3(.0,.01*t,.0));
      float web = turbulence(q*18.2 + a*.96);
      float bubbles = noise(q*124.);
      float cracks = exp(-67.*abs(web-.41));
      float sun = max(dot(normal,normalize(vec3(.37,.71,-.38))),0.);
      float bounce = max(dot(normal,normalize(vec3(-.69,.37,.67))),0.);
      float clouds = (a*.53 + web*.51)*(.66+.54*bubbles);
      float crust=texture2D(profile,vec2(.999,.5)).g;
      c = mix(vec3(.001,.007,.027),vec3(.032,.131,.252),clouds);
      c += vec3(.026,.34,.46) * (web + .21*cracks) * clouds * (1.+crust);
      c *= .48+.72*sun+.52*bounce;
      c += vec3(.14,.78,1.2)*(rim*(1.1+web*2.5) + pow(web,5.)*.54);
      c += vec3(1.24,.78,.37)*(sun*sun*sun)*(1.4+2.*a);
      c += vec3(.65,1.,1.)*(1.-smoothstep(.0,.009,cut-local.z));
    } else {
      float disk = length(local.xy);
      float r = sqrt(cut*cut + disk*disk*(1.-cut*cut));
      vec4 row = texture2D(profile,vec2((r*511.+.5)/512.,.5));
      float pressure = row.r;
      float energy = row.g;
      float mass = row.b;
      float grain = noise(vec3(local.xy*116.,cut*27.));
      float curl = turbulence(vec3(local.xy*5.16,r*4.+t*.018));
      float shell = sin((r*2. + energy*3.6 + mass*2.37)*47.+curl*4.);
      float layer = .62+.32*curl+.14*grain+.062*shell;
      float core = smoothstep(.19,.99,pressure);
      float middle = smoothstep(.11,.63,energy);
      float band = 1.-smoothstep(.0, .026, abs(fract(pressure*8.+.5)-.5));
      vec3 crust = mix(vec3(.008,.017,.085),vec3(.008,.36,.63),energy*1.62);
      vec3 mantle = mix(vec3(.031,.185,.39),vec3(.149,.812,.87),middle);
      c = mix(crust,mantle,smoothstep(.08,.54,energy));
      c = mix(c,vec3(.91,.38,.054),smoothstep(.14,.48,pressure));
      c = mix(c,vec3(3.56,1.62,.41),core);
      c += vec3(1.2,.85,.42)*max(0.,pressure-.44)*4.9;
      float ripple = .5+.5*cos(33.*pressure - t*2.3 + curl);
      c *= layer*(.77+.41*curl+.18*ripple);
      c += vec3(.18,.42,.64)*pow(ripple,6.)*band;
      c += vec3(.28,.49,.6)*band*(.48+.25*mass);
      c += vec3(.15,.66,.98)*pow(disk,21.) + vec3(.72,1.32,1.5)*smoothstep(.977,.999,disk);
      c += vec3(.022,.08,.135)*rim;
    }
    gl_FragColor = vec4(c*(1.+.38*day),1.);
    ${finish}
  }`;

export function star(parent: Group, o: Optics, kit: Kit, initial: Profile) {
  const frame = group(parent);
  frame.rotation.set(.025, -.56, -.145);
  const pixels = textureData(initial);
  const texture = kit.keep(new DataTexture(pixels, samples, 1, RGBAFormat, HalfFloatType));
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  const cut = { value: .43 };
  const mat = (face: number) => kit.keep(new ShaderMaterial({
    uniforms: { face: { value: face }, profile: { value: texture }, day: o.day, t: o.time, cut },
    vertexShader: stellarVertex, fragmentShader: plasma, side: DoubleSide,
  }));
  const shell = part(frame, new SphereGeometry(1, 112, 80), mat(0));
  shell.userData.handle = "probe";
  const slice = part(frame, new CircleGeometry(1, 128), mat(1));
  slice.userData.handle = "probe";
  const mark = group(frame);
  ball(mark, o.light, .021, [0,0,0], 16);
  kit.halo(mark,0xffe5a1,.67,.24,.24,[0,0,.022]);
  const halo = kit.halo(parent,0x61ceff,.49,4.44,4.44,[0,0,-.08]);
  halo.rotation.x = -.28;
  const corona = kit.keep(new ShaderMaterial({
    vertexShader: stellarVertex,
    fragmentShader: `
      varying vec3 world,n;
      void main(){
        float limb = abs(dot(normalize(n),normalize(cameraPosition-world)));
        gl_FragColor = vec4(.22,.75,1.,.62*pow(limb,8.));
        ${finish}
      }`,
    transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending,
  }));
  part(frame, new SphereGeometry(1.077,80,52),corona);
  return {
    frame,
    update(profile: Profile) {
      pixels.set(textureData(profile));
      texture.needsUpdate = true;
    },
    slice(fraction: number) {
      cut.value = fraction;
      const radius = Math.sqrt(Math.max(.000001, 1 - fraction**2));
      slice.scale.set(radius, radius, 1);
      slice.position.z = fraction;
      mark.position.z = fraction + .012;
      mark.visible = slice.visible = fraction < .9999;
    },
  };
}
