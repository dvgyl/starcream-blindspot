import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, Float32BufferAttribute, Fog, HemisphereLight, MeshStandardMaterial, PlaneGeometry, Points, Scene, Vector2, WebGLRenderTarget,
  ShaderMaterial, SphereGeometry,
} from "three";
import type { Group, PerspectiveCamera, WebGLRenderer } from "three";
import { transit } from "./transit.ts";
import { gallery } from "./gallery.ts";
import { orbitSky } from "./space.ts";
import { progressIn } from "../app/journey.ts";
import { CHAMBERS } from "../app/state.ts";
import { finish, randomSequence, surface } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { at, block, cylinder, fillet, graduations, group, HALF, instances, machine, part, release, ring, TAU, turn } from "./parts.ts";

const sky = /* glsl */ `
varying vec3 vWorld;
uniform float uDay;
void main(){
  vec3 ray = normalize(vWorld - cameraPosition);
  float sky = smoothstep(-.4,.4,ray.y);
  float glow = max(0.,dot(ray,normalize(vec3(.35,-.14,-1.))));
  vec3 warm = vec3(.83,.45,.14);
  vec3 c = mix(vec3(.009,.011,.014),vec3(.018,.032,.046),sky);
  c += warm*(.12*pow(glow,18.) + 1.96*pow(glow,118.));
  vec3 noon = mix(vec3(1.72,1.22,.68),vec3(.49,.78,1.05),sky);
  c = mix(c, noon + 1.4*pow(glow,42.),uDay);
  gl_FragColor = vec4(c,1.);
  ${finish}
}`;

function specks(parent: Group, o: Optics) {
  const rnd = randomSequence(1776);
  const points: number[] = [];
  for (let i = 0; i < 1370; i++) points.push(15 * rnd() - 6, rnd() * 8 - 1, rnd() * 13 - 10);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(points, 3));
  const material = o.keep(new ShaderMaterial({
    uniforms: { uTime: o.time, uDay: o.day },
    vertexShader: /* glsl */ `
      uniform float uTime,uDay;
      varying float alpha;
      void main(){
        vec3 p = position;
        float f = fract(sin(dot(p.xz,vec2(41.312,13.15))) * 1909.6);
        p.x += 0.21*sin(p.z+uTime*.33);
        p.y += 0.235*sin(10.*f+uTime*.51);
        float beam = exp(-.17*abs(p.x-1.18*p.y-2.7));
        alpha = (.58+.42*cos(43.*f+uTime*1.9))*beam * (.16+.83*pow(f,4.)) * (1.-uDay*.48);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = clamp(36.*f/max(1.,-mv.z),1.25,3.);
      }`,
    fragmentShader: /* glsl */ `
      varying float alpha;
      void main(){
        float falloff=1.-smoothstep(.09,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(1.,.77,.42,alpha*falloff);
      }`,
    depthWrite: false, blending: AdditiveBlending, transparent: true,
  }));
  at(parent, new Points(geo, material));
}

/** A round reading room with sliding, curved shutter leaves and upper ribs. */
function dome(parent: Group, o: Optics) {
  const room = group(parent);
  const skyMat = o.keep(new ShaderMaterial({
    uniforms: { uDay: o.day }, vertexShader: surface, fragmentShader: sky, side: BackSide, depthWrite: false,
  }));
  const background = part(room, new SphereGeometry(50, 48, 24), skyMat);
  background.renderOrder = -10;
  const panel = o.keep(new MeshStandardMaterial({ color: 0x252725, metalness: 0.25, roughness: 0.63, side: DoubleSide }));
  const shade = o.keep(new MeshStandardMaterial({ color: 0x2b2c2a, metalness: 0.57, roughness: 0.44, side: DoubleSide }));
  const r = 21;
  const wall = part(room, new CylinderGeometry(r, r, 8, 144, 1, true), panel, 0, -6.2, 0);
  wall.receiveShadow = false;
  const fixed = group(room);
  const section = TAU / 24;
  for (let i = 0; i < 24; i++) {
    const a = i * section;
    const x = Math.sin(a);
    const z = Math.cos(a);
    block(fixed, o.gunmetal, [0.44, 15, 0.46], [x * (r - 0.28), 0.7, z * (r - 0.28)]).rotation.y = a;
    block(fixed, o.bronze, [0.068, 12, 0.5], [x * (r - 0.32), 1, z * (r - 0.32)]).rotation.y = a;
    if (i % 2 === 0) {
      const rib = part(fixed, new CylinderGeometry(0.15, 0.15, 6.3, 8), o.bronze, x * 19.4, 6, z * 19.4);
      rib.rotation.order = "YXZ";
      rib.rotation.set(-0.43, a, 0);
    }
  }
  for (const y of [-5.7, -4.9, -3.7, -2.22, -1.95, 3.8, 4.3]) {
    ring(fixed, o.bronze, r - 0.43, 0.31, y, 0.1, 128);
    ring(fixed, o.gunmetal, r - 0.45, 0.32, y - 0.12, 0.12, 128);
  }
  machine(fixed, false);

  const shutters = group(room);
  for (let i = 0; i < 24; i++) {
    const arc = i === 10 ? 0.12 : i === 11 ? 0.52 : i % 5 === 0 ? 0.93 : 0.986;
    const a = section * i;
    const panel = part(shutters, new CylinderGeometry(r, r, 10, 8, 1, true, a, arc * section), shade, 0, 2.8, 0);
    panel.receiveShadow = false;
    const end = a + arc * section;
    cylinder(shutters, o.bronze, 0.058, 10, [Math.sin(end) * (r - 0.07), 2.8, Math.cos(end) * (r - 0.07)], 8);
  }
  machine(shutters, false);
  const leaves = group(room);
  for (let i = 0; i < 6; i++) {
    const hood = part(leaves, new SphereGeometry(15.5 - i * 0.07, 56, 6, 0, TAU, i * 0.23, 0.228), panel, 0, 2.8, 0);
    hood.receiveShadow = false;
  }
  machine(leaves, false);

  return (daylight: number) => {
    shutters.position.y = 6.8 * daylight;
    shutters.rotation.y = -0.043 * daylight;
    leaves.rotation.z = 0.86 * daylight;
    shade.color.setRGB(0.016 + 0.15 * daylight, 0.019 + 0.11 * daylight, 0.021 + 0.07 * daylight);
    panel.color.setRGB(0.016 + 0.37 * daylight, 0.018 + 0.31 * daylight, 0.017 + 0.22 * daylight);
  };
}

function bench(parent: Group, o: Optics) {
  const base = group(parent);
  cylinder(base, o.stone, 5.32, 0.56, [0, -0.282, 0], 192);
  turn(base, o.gunmetal, [[4.86, -1.26], [5.09, -0.91], [5.29, -0.85], [5.35, -0.72], [5.36, -0.08], [5.34, 0], [5.31, 0]], 192);
  ring(base, o.bronze, 5.36, 0.15, -0.27, 0.47, 192);
  for (const h of [-0.1, -0.44, -0.6, -0.74]) fillet(base, o.brass, 5.4, 0.035, h, 192);
  ring(base, o.brass, 5.16, 0.4, -0.02, 0.112, 192);
  ring(base, o.lacquer, 5.17, 0.29, 0.04, 0.019, 192);
  ring(base, o.bright, 5.36, 0.046, 0.033, 0.068, 192);
  ring(base, o.bronze, 4.86, 0.12, -0.01, 0.052, 192);
  ring(base, o.bright, 4.89, 0.012, 0.021, 0.012, 192);
  for (const r of [1.58, 2.38, 2.42, 3.21, 3.68, 3.72, 4.57, 4.62]) {
    ring(base, o.bronze, r, 0.012, 0.001, 0.007);
  }
  ring(base, o.gunmetal, 4.04, 0.21, -0.036, 0.098);
  ring(base, o.brass, 4.04, 0.08, 0.007, 0.041);
  ring(base, o.bright, 4.18, 0.03, 0.009);
  ring(base, o.bright, 3.92, 0.02, 0.014);
  machine(base, false);
  graduations(base, o.inlay, 5.287, 0.055, 720, 0.245);
  graduations(base, o.bronze, 4.55, 0.009, 360, 0.25, 0.008);
  graduations(base, o.brass, 3.66, 0.009, 144, 0.105, 0.007);
  instances(base, new CylinderGeometry(0.042, 0.048, 0.024, 14), o.steel, 80, (item, i) => {
    item.position.set(4.745 * Math.sin(i * TAU / 80), 0.009, 4.745 * Math.cos(i * TAU / 80));
  });
  instances(base, new BoxGeometry(0.066, 0.009, 0.009), o.ink, 80, (item, i) => {
    item.position.set(4.745 * Math.sin(i * TAU / 80), 0.022, 4.745 * Math.cos(i * TAU / 80));
    item.rotation.y = i * 5.11;
  });
  const markers = CHAMBERS.map(({ id }, i) => {
    const a = (i - 1.5) * 0.69;
    const stop = group(base, 4.94 * Math.sin(a), 0, 4.94 * Math.cos(a));
    stop.rotation.y = a;
    stop.userData.handle = id;
    cylinder(stop, o.bronze, 0.244, 0.114, [0, 0.07, 0]);
    ring(stop, o.bright, 0.218, 0.046, 0.13, 0.052, 48);
    cylinder(stop, o.lacquer, 0.197, 0.032, [0, 0.132, 0]);
    for (let j = 0; j <= i; j++) block(stop, o.inlay, [0.021, 0.008, 0.167], [(j - i / 2) * 0.063, 0.15, 0]);
    machine(stop, true);
    const active = ring(stop, o.light, .18, .012, .15, .014, 48);
    const seal = ring(stop, o.light, .235, .018, .158, .008, 64);
    return { active, seal };
  });
  return markers;
}

export function world(scene: Scene, o: Optics) {
  const parent = group(scene);
  const distant = new Scene();
  const orbit = orbitSky();
  const uSpace = { value: 0 };
  const parallax = { value: new Vector2() };
  const open = dome(group(distant), o);
  const skylight = at(distant, new HemisphereLight(0xa7bacf, 0x786349, 0.46));
  const sunset = at(distant, new DirectionalLight(0xffc178, 0.9), 5, 3, 7);
  const backdrop = new WebGLRenderTarget(512, 288);
  const size = { value: new Vector2(512, 288) };
  const bokeh = o.keep(new ShaderMaterial({
    uniforms: { time: o.time, image: { value: backdrop.texture }, size, uDay: o.day, uSpace, spaceMap: { value: orbit.sky }, parallax },
    depthWrite: false, depthTest: false,
    vertexShader: "varying vec2 coord; void main(){coord=uv; gl_Position=vec4(position.xy,1.,1.);}",
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      uniform sampler2D image,spaceMap;
      uniform float uSpace,time;
      uniform vec2 parallax;
      uniform vec2 size;
      uniform float uDay;
      void main() {
        vec2 uv = coord;
        vec2 drift = vec2(.014*sin(.095*time),.011*cos(.126*time));
        vec3 cosmic = texture2D(spaceMap,uv*.916+.042+parallax+drift).rgb/.68;
        if(uSpace >= 1.) {
          gl_FragColor = vec4(cosmic*cosmic,1.);
          ${finish}
          return;
        }
        vec2 d = vec2(1.65)/size;
        vec3 color = texture2D(image, uv).rgb * .17;
        color += .12 * (texture2D(image,uv+d*vec2(.82,.29)).rgb + texture2D(image,uv+d*vec2(-.82,-.29)).rgb);
        color += .12 * (texture2D(image,uv+d*vec2(-.29,.82)).rgb + texture2D(image,uv+d*vec2(.29,-.82)).rgb);
        color += .0875 * (texture2D(image,uv+d*vec2(1.1,-.93)).rgb + texture2D(image,uv+d*vec2(-1.1,.93)).rgb);
        color += .0875 * (texture2D(image,uv+d*vec2(.93,1.1)).rgb + texture2D(image,uv+d*vec2(-.93,-1.1)).rgb);
        vec2 fromSun = (uv-vec2(.88-uDay*.24,1.09))*vec2(1.15,.76);
        float sunlight = exp(-6.6*length(fromSun));
        float horizon = smoothstep(.02,.88,uv.y);
        float ray = (uv.x-.84-.32*(uv.y-.74)+uDay*.32)/(1.68-uv.y);
        float beam = exp(-abs(ray)*13.) + .36*exp(-abs(ray+.19)*23.) + .7*exp(-abs(ray-.084)*49.);
        color *= mix(vec3(.145,.156,.17),vec3(.92,.86,.78),uDay);
        color += vec3(1.,.58,.23)*((.62 + uDay*.17)*sunlight + .116*beam*horizon);
        float slit = pow(max(0.,cos(38.*ray+1.8)),16.)*.45 + pow(max(0.,cos(75.*ray-1.3)),42.)*.25;
        color += vec3(.86,.45,.17) * beam * slit * horizon * .11;
        color += vec3(.004,.013,.022)*horizon;
        color *= 1.-.56*exp(-8.*length((uv-vec2(.61,.63))*vec2(1.7,.84)));
        color *= .38+.62*smoothstep(-.12,.72,uv.y);
        gl_FragColor = vec4(mix(color,cosmic*cosmic,uSpace),1.);
        ${finish}
      }`,
  }));
  const background = part(parent, new PlaneGeometry(2,2), bokeh);
  background.frustumCulled = false;
  background.renderOrder = -1000;
  const drive = gallery(parent, o);
  const travel = transit(parent,o);
  const fog = new Fog(0x101828, 15, 35);
  scene.fog = fog;
  const night = new Color(0x0c182c), dayFog = new Color(0xdfd3bd);
  specks(parent, o);
  const markers = bench(parent, o);
  scene.environment = o.studio.texture;
  const key = at(scene, new DirectionalLight(0xffdc9c, 3.3), 6, 8, -4);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 26 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.00032;
  key.shadow.normalBias = 0.014;
  key.shadow.radius = 2;
  const windowLight = at(scene, new DirectionalLight(0xffe9bb, 1.4), -4, 4.5, 6);
  const fill = at(scene, new HemisphereLight(0xbaccda, 0x8f6240, 0.48));
  const warm = new Color(0xffc379);
  const white = new Color(0xffedce);
  const moon = new Color(0xa0cdfb);
  const cold = at(scene,new DirectionalLight(0x6aa3fe,0),-7,3,-4);
  const pool = part(parent, new PlaneGeometry(9.8, 5.1), o.glow(0xffb74d, 0.017), 1, 0.007, -0.2);
  pool.rotation.x = -HALF;
  return {
    key,
    animate(aspect: number, speed: number) {
      drive(o.time.value);
      travel(aspect, speed);
    },
    backdrop(renderer: WebGLRenderer, camera: PerspectiveCamera) {
      fog.near = camera.position.length() + 1.6;
      fog.far = fog.near + 16;
      const h = Math.round(512 / camera.aspect);
      if (h !== size.value.y) {
        backdrop.setSize(512, h);
        size.value.set(512, h);
      }
      const shadows = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = false;
      if (uSpace.value>0) orbit.capture(renderer,camera,camera.aspect);
      parallax.value.set(.026*Math.sin(camera.rotation.y), .024*Math.sin(camera.rotation.x+.38));
      if (uSpace.value<1) {
        renderer.setRenderTarget(backdrop);
        renderer.render(distant,camera);
        renderer.setRenderTarget(null);
      }
      renderer.shadowMap.enabled = shadows;
    },
    set(day: number, chamber: string, space: number, progress: number) {
      fog.color.lerpColors(night, dayFog, day);
      uSpace.value = space;
      cold.intensity = 1.51 * space;
      o.day.value = day;
      open(day);
      scene.environmentIntensity = 0.29 + 0.18 * day;
      sunset.intensity = 0.48 + 0.75 * day;
      skylight.intensity = 0.43 + 0.55 * day;
      key.position.set(6.5 - day * 10, 5.7 + day * 3.1, -5.3);
      key.intensity = 1.98 + day * 1.21;
      key.color.lerpColors(warm, white, day);
      windowLight.intensity = .46 + .4*day - .13*space;
      windowLight.color.lerpColors(white,moon,space);
      key.intensity += .63*space;
      scene.environmentIntensity -= .047*space;
      fill.intensity = 0.28 + 0.35 * day;
      markers.forEach((m, i) => {
        m.active.visible = CHAMBERS[i]!.id === chamber;
        const room = CHAMBERS[i]!.id;
        m.seal.visible = (room === "pulsar" || room === "tables") && progressIn(progress, room === "pulsar" ? 0 : 1) === 15;
      });
    },
    dispose() { orbit.dispose(); key.shadow.dispose(); backdrop.dispose(); release(distant); },
  };
}
