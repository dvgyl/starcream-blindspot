import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute,
  Line, LineBasicMaterial, PlaneGeometry, Points, RingGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from "three";
import type { Group, Object3D } from "three";
import type { Kit } from "./fixtures.ts";
import { finish, randomSequence, surface } from "./optics.ts";
import { at, group, part, TAU } from "./parts.ts";

// The atlas and the orrery show illustrations. The bench shows the measurements.
const turbulence = /* glsl */ `
  float hash(vec3 p) {
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec3 p) {
    vec3 i=floor(p), u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),u.x),
          mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),u.x),u.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),u.x),
          mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),u.x),u.y),u.z);
  }
  float fbm(vec3 p) {
    float f=0.,a=.51;
    for(int i=0;i<5;i++) {
      f+=a*noise(p);
      p=p.yzx*2.09+12.61;
      a*=.51;
    }
    return f;
  }`;

function globe(parent: Object3D, kit: Kit, r: number, mode: number, time: {value:number}) {
  const material = kit.keep(new ShaderMaterial({
    uniforms: { mode: { value: mode }, time },
    vertexShader: /* glsl */ `
      varying vec3 n, p;
      void main() {
        n = normalMatrix*normal;
        p = normal;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float mode,time;
      varying vec3 n,p;
      ${turbulence}
      void main() {
        vec3 normal = normalize(n);
        vec3 off = normalize(p);
        float rim = 1.-max(0.,normal.z);
        vec3 light = normalize(vec3(-.72,.58,.12));
        float l = dot(normal,light);
        float t = time*.052;
        float terrain = fbm(4.7*off-t);
        float wisps = fbm(12.*off+vec3(terrain*3.4,t,0.));
        vec3 color;
        if (mode<.5) {
          float zones = sin(39.*p.y+terrain*11.+t*3.);
          color=mix(vec3(.05,.23,1.),vec3(.4,1.75,5.),wisps+.13*zones);
          color*=.6+.8*terrain+.52*l;
          color+=vec3(.44,.7,1.7)*pow(rim,1.3)*2.6;
        } else if(mode<1.5) {
          float flame = fbm(off*38.+vec3(wisps*5.,terrain*8.,t));
          float current = smoothstep(.31,.79,wisps*.62+terrain*.24+flame*.22);
          float lines = pow(1.-abs(sin(7.3*terrain+wisps*6.3+flame*3.)),3.);
          color=mix(vec3(.32,.07,.011),vec3(2.45,.8,.076),current);
          color+=vec3(1.9,1.17,.36)*pow(flame,3.5)+vec3(.72,.32,.035)*lines;
          color*=.6+.54*terrain+.24*l;
          color+=vec3(2.2,.98,.27)*pow(rim,1.83);
        } else {
          float y=off.y+.035*terrain+.014*wisps;
          float swirls=fbm(vec3(off.x,off.y*16.,off.z)*5.+wisps*1.46);
          float band=.43+.23*sin(22.*y+swirls)+.096*sin(92.*y+swirls*6.)+.23*swirls;
          color=mix(vec3(.009,.072,.092),vec3(.36,.85,.79),smoothstep(.06,.83,band));
          color=mix(color,vec3(.87,.73,.49),smoothstep(.61,.83,swirls)*.53);
          float rings=length(off.xy-vec2(-.46,.12)*off.z);
          float shadow=smoothstep(-.36,-.26,y+.126*off.x)*(1.-smoothstep(-.17,-.08,y+.126*off.x));
          color*=.014+.99*pow(max(l+.12,0.),.78)*(1.-shadow*.68)+.022*rings;
          color+=vec3(.019,.1,.19)*pow(rim,2.);
          color+=vec3(.42,1.,1.33)*pow(rim,3.65)*(.088+.88*max(l,0.));
        }
        gl_FragColor=vec4(color,1.);
        ${finish}
      }`,
  }));
  return part(parent, new SphereGeometry(r, 80, 48), material);
}

function path(parent: Object3D, kit: Kit, points: Vector3[], color: number, opacity: number) {
  const mat = kit.keep(new LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  return at(parent, new Line(new BufferGeometry().setFromPoints(points), mat));
}

function orbit(parent: Object3D, kit: Kit, r: number, color: number, opacity: number) {
  return path(parent, kit, Array.from({ length: 161 }, (_, i) => {
    const a = i * TAU / 160;
    return new Vector3(Math.cos(a)*r,Math.sin(a)*r,0);
  }), color, opacity);
}

function jet(parent: Group, kit: Kit, time: {value:number}) {
  const beam = kit.keep(new ShaderMaterial({
    uniforms: { time }, vertexShader: surface,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float time;
      void main() {
        float x = abs(vUv.x-.5)*2.;
        float y = vUv.y;
        float w = .059+.3*y;
        float body = exp(-x*2.31/w);
        float pulse = .73+.27*cos(26.*y-time*4.3);
        float thin = exp(-x*7.33/w);
        float mist = exp(-x*2.37/(.63*y+.27));
        vec3 color=vec3(.13,.54,1.)*body+vec3(.83,1.,1.)*thin+vec3(.135,.36,.82)*mist*.27;
        gl_FragColor=vec4(color,pow(max(0.,1.-y),1.3)*pulse);
        ${finish}
      }`,
    blending: AdditiveBlending, side: DoubleSide, transparent: true, depthWrite: false,
  }));
  part(parent,new PlaneGeometry(1.54,2.58),beam,0,1.29,.018);
}

export function binary(parent: Group, kit: Kit, time: {value:number}) {
  const core = group(parent,-.21,0,0);
  core.rotation.z = -.47;
  const star = globe(core,kit,.48,0,time);
  kit.halo(core,0x317cff,.64,4.4,4.4,[0,0,-.5]);
  kit.halo(core,0x7cdcff,.99,1.72,1.72,[0,0,-.48]);
  for (const sign of [-1,1]) {
    const arm = group(core);
    if (sign < 0) arm.rotation.z = Math.PI;
    jet(arm,kit,time);
  }
  const lines = group(core);
  for (let i=0;i<14;i++) {
    const angle = i*TAU/14;
    const r = 1.14+.17*Math.sin(angle*5.);
    path(lines,kit,Array.from({length:61},(_,j) => {
      const a=j*Math.PI/60;
      const d=r*Math.sin(a)**2;
      return new Vector3(d*Math.sin(a)*Math.cos(angle),d*Math.cos(a)*1.84,d*Math.sin(a)*Math.sin(angle));
    }),0x72bcff,.25);
  }
  const track=group(parent);
  track.rotation.set(1.17,-.29,.25,"ZXY");
  orbit(track,kit,1.26,0x95c4ff,.56);
  orbit(track,kit,1.31,0x95c4ff,.15);
  const moon=group(parent);
  globe(moon,kit,.187,1,time);
  const halo=kit.halo(moon,0xffc16b,.93,.99,.99,[0,0,-.2]);
  return (t: number) => {
    core.rotation.z = -.36 + .58 * Math.sin(t * 1.51);
    core.rotation.x = .43 * Math.cos(t * 1.51);
    star.rotation.y=t*.49;
    lines.rotation.y=t*.72;
    const a = t*.69+.15;
    moon.position.set(Math.cos(a)*1.26,Math.sin(a)*1.26,0).applyQuaternion(track.quaternion);
    halo.scale.setScalar(.96+.13*Math.sin(t*2.71));
  };
}

export function spiral(parent: Group, kit: Kit, time: {value:number}, scale: {value:number}) {
  const disc=group(parent);
  disc.rotation.set(.91,0,.49,"ZXY");
  const stars=group(disc);
  const rng=randomSequence(90187);
  const core=new Color(0xff9834), blue=new Color(0x3b78ff), pink=new Color(0xeb68e1);
  const tint=new Color();
  const count=48600;
  const pos=new Float32Array(count*3),colors=new Float32Array(count*3),detail=new Float32Array(count*3);
  const gaussian = () => (rng()+rng()+rng()+rng()-2)*1.73;
  for (let i=0; i<count; ++i) {
    const radius = .023+1.91*rng()**.83;
    const diffuseness = i%6===0 ? .57 : .054+.034*radius;
    const arm = (i%4)*TAU/4;
    const angle = arm+1.48*Math.log(radius+.095)+1.32*radius+gaussian()*diffuseness;
    const r=radius*(.94+.034*gaussian());
    const z=gaussian()*(.13*Math.exp(-3.72*r)+.034);
    const j=3*i;
    pos[j]=r*Math.cos(angle); pos[j+1]=r*Math.sin(angle); pos[j+2]=z;
    const a=rng(), intensity=rng()**3.4, outer=r/2;
    tint.copy(core).lerp(blue,Math.min(1,outer*1.37)).lerp(pink,a**5);
    if(i%19===0) tint.lerp(core,.8);
    colors[j]=tint.r; colors[j+1]=tint.g; colors[j+2]=tint.b;
    detail[j]=(.76+intensity*1.7)*(i%17===0?2.72:1.);
    detail[j+1]=(.079+.66*intensity)*(1-outer**4)*.74;
    detail[j+2]=rng()*TAU;
  }
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(pos,3));
  geo.setAttribute("tint",new Float32BufferAttribute(colors,3));
  geo.setAttribute("detail",new Float32BufferAttribute(detail,3));
  const material=kit.keep(new ShaderMaterial({
    uniforms: { time, scale }, transparent:true, depthWrite:false, blending:AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 tint,detail;
      varying vec4 color;
      uniform float time,scale;
      void main() {
        color=vec4(tint,detail.y*(.82+.18*cos(time*1.06+detail.z)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(detail.x*scale,.7,14.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 color;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float a=max(0.,1.-dot(d,d));
        gl_FragColor=vec4(color.rgb,color.a*a*a*a);
        ${finish}
      }`,
  }));
  at(stars,new Points(geo,material));
  kit.halo(disc,0x7d84ff,.27,3.95,3.92,[0,0,0]);
  kit.halo(disc,0xff9452,.78,1.76,1.74,[0,0,.02]);
  kit.halo(parent,0xffbb67,.87,1.23,1.23,[0,0,.12]);
  kit.halo(parent,0xfff5dc,1.03,.57,.57,[0,0,.14]);
  return (t: number) => { stars.rotation.z = t*.094; };
}

export function sun(parent: Group, kit: Kit, time: {value:number}) {
  const sphere=globe(parent,kit,.89,1,time);
  const corona=kit.keep(new ShaderMaterial({
    uniforms:{time},vertexShader:surface,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float time;
      ${turbulence}
      void main(){
        vec2 q = (vUv-.5)*3.84;
        float r = length(q);
        vec2 dir = q/max(.001,r);
        float h = max(0.,r-.89);
        float a = fbm(vec3(dir*7.,h-time*.115));
        float b = fbm(vec3(dir*44.+a*4.,h*3.-time*.27));
        float f = fbm(vec3(dir*173.+a*5.,h*5.-time*.38));
        float arc = exp(-h*13.) * smoothstep(.2,.79,a*b*1.42+f*.49);
        float fringe = exp(-h*(6.+23.*b))*(a + .21*b+.3*f);
        vec3 color = vec3(1.,.25,.027)*(arc+fringe*.75)+vec3(1.71,.96,.32)*exp(-h*82.);
        gl_FragColor=vec4(color,.95*exp(-h*1.74));
        ${finish}
      }`,
    transparent:true, depthWrite:false, blending:AdditiveBlending,
  }));
  part(parent,new PlaneGeometry(3.84,3.84),corona,0,0,-.031);
  kit.halo(parent,0xff9831,.75,4.78,4.78,[0,0,-.91]);
  kit.halo(parent,0xff6e21,.28,8.9,8.9,[0,0,-.92]);
  const loops=group(parent);
  const rng=randomSequence(258);
  for (let i=0; i<39; ++i) {
    const a=rng()*TAU,w=.058+rng()*.16,h=.083+rng()**3*.41;
    const p=rng();
    const large=i%8===0;
    for (let side=0;side<(large?5:1);side++) {
      path(loops,kit,Array.from({length:28},(_,j) => {
        const u=j/27;
        const t=a+w*Math.cos(u*Math.PI)+(u-.5)*(.082+side*.008);
        const r=.823+(h+side*.012)*Math.sin(Math.PI*u);
        return new Vector3(r*Math.cos(t),r*Math.sin(t),(.23+p*.24)*Math.sin(u*Math.PI));
      }),large?0xffcb6d:0xff982e,.24);
    }
  }
  return (t: number) => { sphere.rotation.y = t*.139; loops.rotation.z = .033*Math.sin(.31*t); };
}

export function ringWorld(parent: Group, kit: Kit, time: {value:number}) {
  const axis = group(parent);
  axis.rotation.z = -.37;
  const planet=globe(axis,kit,.78,2,time);
  const bands=group(axis);
  bands.rotation.x=1.25;
  const material=kit.keep(new ShaderMaterial({
    uniforms:{time},
    vertexShader: /* glsl */ `
      varying vec3 p;
      void main(){
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 p;
      uniform float time;
      void main(){
        float r = length(p.xy);
        float lines = .46+.18*sin(r*237.)+.119*cos(r*587.)+.073*sin(r*1191.);
        float layer = .52+.13*cos(r*21.)+.32*sin(r*38.);
        float band = .41+.57*smoothstep(.98,1.12,r)-.67*smoothstep(1.59,1.64,r);
        float shade=mix(.13,1.,smoothstep(.48,.81,abs(p.y+.47*p.x))+(1.-step(.0,p.x)));
        float gap = smoothstep(.009,.034,abs(r-1.384));
        gap *= .21+.79*smoothstep(.003,.018,abs(r-1.21));
        float glint = pow(max(0.,sin(14.*r-time*.31+p.x*3.2)),20.);
        vec3 color = mix(vec3(.24,.31,.36),vec3(.88,.61,.27),.58*lines+.58*layer);
        color*=min(1.,shade)*(.47+.62*lines+.31*glint);
        gl_FragColor=vec4(color,gap*band*(.26+.67*lines+.26*layer));
        ${finish}
      }`,
    transparent:true, depthWrite:false, side:DoubleSide,
  }));
  part(bands,new RingGeometry(.928,1.745,192),material);
  orbit(bands,kit,1.807,0x8fffe9,.36);
  orbit(bands,kit,1.66,0xffefcc,.8);
  orbit(bands,kit,1.47,0xffd5a0,.48);
  const moon=globe(bands,kit,.094,2,time);
  kit.halo(parent,0x41dbd0,.5,3.06,3.06,[-.26,.23,-1.9]);
  kit.halo(parent,0x3599ce,.19,6.7,6.7,[-.1,.15,-2.]);
  return (t: number) => {
    const a=t*.406+2.28;
    moon.position.set(1.807*Math.cos(a),1.807*Math.sin(a),0);
    planet.rotation.y=t*.15;
    bands.rotation.x=1.25+.054*Math.sin(t*.22);
  };
}
