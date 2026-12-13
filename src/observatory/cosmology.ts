import {
  AdditiveBlending, BoxGeometry, CircleGeometry, Group, MeshBasicMaterial, Shape, ShapeGeometry, MeshStandardMaterial,
} from "three";
import type { FrameInput } from "../app/instrument.ts";
import { field, nearest } from "../app/observations.ts";
import type { Apparatus } from "./carriage.ts";
import { tracks } from "./carriage.ts";
import { Kit, slider, surround } from "./fixtures.ts";
import { clamp, ease } from "./motion.ts";
import type { Optics } from "./optics.ts";
import { ball, block, cylinder, fillet, group, HALF, instances, machine, part, ring, rod } from "./parts.ts";
import { ribbon } from "./ribbon.ts";

type Setting = NonNullable<ReturnType<typeof field>>;
const limitZ = .7;
const along = (q: number) => (q - .5) * 6.24;

function balance(root: Group, o: Optics, kit: Kit, first: Setting) {
  const assembly = group(root, .11, .79, -1.13);
  const radius = 2.37;
  const sweep = 1.19;
  const dial = group(assembly);
  dial.rotation.x = HALF;
  dial.rotation.y = Math.PI - sweep;
  ring(dial, o.bronze, radius, .347, -.02, .142, 144, 2 * sweep);
  ring(dial, o.brass, radius, .332, .046, .051, 144, 2 * sweep);
  ring(dial, o.lacquer, radius, .261, .074, .026, 144, 2 * sweep);
  fillet(dial, o.bright, radius + .124, .011, .087, 144, 2 * sweep).rotation.z = HALF - 2 * sweep;
  ring(dial, o.bright, radius - .185, .028, -.003, .044, 144, 2 * sweep);
  ring(dial, o.brass, radius - .273, .034, -.042, .053, 144, 2 * sweep);
  machine(dial);
  instances(dial, new BoxGeometry(), o.inlay, 161, (p, i) => {
    const angle = i / 160 * 2 * sweep;
    const length = i % 10 === 0 ? .175 : i % 5 === 0 ? .111 : .062;
    p.scale.set(i % 10 === 0 ? .016 : .008, .012, length);
    const r = radius - .117 + length / 2;
    p.rotation.y = angle;
    p.position.set(Math.sin(angle) * r, .092, Math.cos(angle) * r);
  });
  const support = group(assembly);
  const face = kit.keep(new MeshStandardMaterial({ color: 0x14272b, roughness: .51, metalness: .28, envMapIntensity: .37 }));
  part(support, new CircleGeometry(radius-.075, 128, HALF-sweep, 2*sweep), face, 0,0,-.12);
  const etching = group(assembly,0,0,-.092);
  etching.rotation.x = HALF;
  etching.rotation.y = Math.PI-sweep;
  for (const r of [.516,.872,1.648,2.075]) ring(etching, o.bronze, r, .009, .001, .005, 128, 2*sweep);
  machine(etching,false);
  instances(etching,new BoxGeometry(),o.gunmetal,33,(item,i)=>{
    const a = i*2*sweep/32;
    item.scale.set(.007,.006,i%4===0?1.5:.39);
    const r = i%4===0 ? 1.26 : 1.838;
    item.position.set(Math.sin(a)*r,.013,Math.cos(a)*r);
    item.rotation.y = a;
  });
  kit.halo(assembly,0x659db3,.192,4.55,2.64,[0,1.416,-.071]);
  const post = 2.37 * Math.sin(sweep);
  for (const s of [-1,1]) {
    const x = post * s;
    cylinder(support, o.bronze, .219, .15, [x, -.66, 0]);
    cylinder(support, o.brass, .094, 1.56, [x,.08,0]);
    cylinder(support, o.gunmetal, .117, .63, [x, -.324, 0]);
    for (const y of [-.51, -.43, -.067, .03, .711]) ring(support, o.brass, .118, .036, y, .058, 24);
    cylinder(support, o.brass, .161, .24, [x,.832,0]).rotation.x = HALF;
    cylinder(support, o.steel, .101, .267, [x,.832,0], 12).rotation.x = HALF;
    rod(support, o.bronze, .028, [x, .83, 0], [0, 0, 0]);
    block(support, o.bright, [.113,.019,.012], [x,.832,.139]);
  }
  // The fixed vertical index marks zero. The arc shows the certified range.
  rod(support, o.bright, .009, [0, .04, 0], [0, radius + .18, 0]);
  block(support, o.light, [.024, .305, .026], [0, radius, .096]);
  for (const s of [-1,1]) {
    block(support, o.bright, [.196, .031, .029], [s * 1.44, 1.423, .066], .011);
  }
  block(support, o.bright, [.032,.197,.032], [1.44,1.423,.066], .011);
  machine(support);
  const needle = group(assembly, 0, 0, .144);
  cylinder(needle, o.brass, .189, .246, [0,0,.04]).rotation.x = HALF;
  cylinder(needle, o.gunmetal, .146, .29, [0,0,.047]).rotation.x = HALF;
  cylinder(needle, o.bright, .081, .312, [0,0,.059]).rotation.x = HALF;
  const blade = new Shape();
  blade.moveTo(-.084, -.39);
  blade.lineTo(-.041, radius-.29);
  blade.lineTo(0, radius+.049);
  blade.lineTo(.041, radius-.29);
  blade.lineTo(.084, -.39);
  blade.closePath();
  part(needle, new ShapeGeometry(blade), o.brass);
  rod(needle, o.light, .012, [0,.17,.01], [0,radius-.08,.01], 6);
  block(needle, o.bronze, [.221,.145,.109], [0,-.331,0], .032);
  machine(needle);
  kit.halo(needle, 0xffcb64, .62, .56, .58, [0,radius-.096,.07]);
  const segment = group(assembly, 0, 0, .126);
  const marks = instances(segment, new BoxGeometry(.03,.066,.025), o.light, 48, () => {});
  const glowing = group(segment);
  function range(value: Setting) {
    const [low, high] = value.arc;
    const a = low * sweep / value.limit, b = high * sweep / value.limit;
    for (let i=0; i<marks.count; i++) {
      const angle = a + (b-a) * i / (marks.count-1);
      glowing.position.set(Math.sin(angle)*(radius-.194), Math.cos(angle)*(radius-.194), 0);
      glowing.rotation.z = -angle;
      glowing.updateMatrix();
      marks.setMatrixAt(i, glowing.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
    marks.computeBoundingSphere();
  }
  range(first);
  let angle = -sweep * first.mark / first.limit;
  let start = angle;
  let next = angle;
  let progress = 1;
  return {
    set(value: Setting) {
      range(value);
      start = angle;
      next = -sweep * value.mark / value.limit;
      progress = 0;
    },
    tick(dt: number, reduced: boolean) {
      const moving = progress < 1;
      progress = reduced ? 1 : clamp(progress + dt / 1.17);
      const swing = 1 - Math.exp(-5.9 * progress) * (Math.cos(13 * progress) + .454 * Math.sin(13 * progress));
      angle = progress === 1 ? next : start + (next - start) * swing;
      needle.rotation.z = angle;
      return moving;
    },
  };
}

function gateAndLens(root: Group, o: Optics, kit: Kit) {
  const gate = group(root);
  const arch = group(gate);
  for (const s of [-1,1]) {
    const z = -.491 + s * .385;
    cylinder(arch, o.brass, .029, 1.64, [0,1.28,z], 16);
    cylinder(arch, o.bright, .084, .147, [0,.557,z], 24);
    cylinder(arch, o.bronze, .049, .21, [0,1.96,z], 16);
  }
  block(arch, o.brass, [.067,.083,.89], [0,2.082,-.49], .021);
  block(arch, o.light, [.011,1.57,.026], [0,1.30,-.08]);
  machine(arch);
  const ripples = [0,1,2].map(() => {
    const material = kit.keep(new MeshBasicMaterial({
      color: 0xffc567, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    const wave = fillet(gate,material,1,.012,1.65,64);
    wave.position.z = -.46;
    wave.rotation.x = -.24;
    return { wave, material };
  });
  const lens = group(root, -2.36, 1.779, .83);
  lens.rotation.set(-.18, -.093, 0);
  surround(lens, o, .66, [0,0,0]);
  const holder = group(lens);
  cylinder(holder, o.brass, .05, .73, [0,-.972,0]);
  cylinder(holder, o.bronze, .13, .25, [0,-1.259,0]);
  for (const s of [-1, 1]) {
    block(holder, o.inlay, [.45,.005,.005], [s * .226,0,.016]);
    block(holder, o.inlay, [.005,.45,.005], [0,s * .226,.016]);
  }
  machine(holder);
  part(lens, new CircleGeometry(.584, 80), o.lacquer, 0, 0, -.028);
  part(lens, new CircleGeometry(.58, 80), o.lens, 0, 0, .088).renderOrder = 5;
  const curve = ribbon(lens, o, kit, 0xffb44a, .015, .052);
  const upright = group(lens);
  fillet(upright, o.brass, .485, .007, 0, 64);
  upright.rotation.x = HALF;
  kit.halo(lens, 0xffbb67, .157, 1, 1, [0,0,.137]);
  return {
    anchor: group(lens, 0, .79, 0),
    tick(t: number) {
      ripples.forEach(({wave,material},i) => {
        const u = (t * .4 + i / 3) % 1;
        wave.scale.setScalar(.06 + .92 * u);
        material.opacity = .91 * (1 - u) ** 1.4;
      });
    },
    set(value: Setting) {
      gate.position.x = along(value.gate / limitZ);
      const series = value.curve;
      const window = value.capped ? .15 : .00002;
      const samples: [number, number, number][] = [];
      series.z.forEach((z, i) => {
        const u = Math.log1p(z) - Math.log1p(value.gate);
        if (Math.abs(u) > window * 1.001) return;
        const v = series.w[i]!;
        const y = value.capped ? -.13 + 1.8 * (v + 1) : .253 * v;
        samples.push([u / window * .387, y - .014, y + .014]);
      });
      if (samples.length > 1) curve.set(samples);
      curve.mesh.visible = samples.length > 1;
    },
  };
}

export function cosmology(root: Group, o: Optics, input: FrameInput): Apparatus {
  const kit = new Kit();
  tracks(root, o);
  let current = input;
  let value = field(input)!;
  let next = value;
  const dial = balance(root, o, kit, value);
  const gate = gateAndLens(root, o, kit);
  const history = ribbon(root, o, kit, 0xf3a844, .48, -.49);
  const potential = ribbon(root, o, kit, 0x42bcd4, .42, .426, .013);
  potential.mesh.renderOrder = 4;
  const shutter = group(root, 0, .445, .842);
  const blind = group(shutter);
  block(blind, o.lacquer, [6.401,1.714,.049], [0,.857,0], .021);
  for (let i = 0; i <= 12; i++) block(blind, i % 4 === 0 ? o.brass : o.gunmetal, [6.43,.028,.069], [0,i*.142,0], .01);
  machine(blind);
  const probe = slider(root, o, [0,.621,1.02]);
  const reading = group(root, -.744, .096, 1.93);
  const lever = group(root,-.747,.137,1.816);
  const saddle = group(lever);
  block(saddle,o.bronze,[2.573,.192,.658],[0,0,0],.058);
  block(saddle,o.brass,[2.47,.091,.594],[0,.087,0],.044);
  block(saddle,o.lacquer,[2.38,.064,.53],[0,.131,0],.023);
  block(saddle,o.bronze,[1.98,.07,.121],[0,.167,0],.023);
  block(saddle,o.ink,[1.923,.022,.069],[0,.198,0],.008);
  for (const x of [-.81,0,.81]) {
    for (const s of [-1,1]) block(saddle,o.inlay,[.024,.013,.097],[x,.167,s*.161]);
  }
  machine(saddle);
  const thumb = group(lever);
  thumb.userData.handle = "step";
  cylinder(thumb,o.steel,.063,.293,[0,.291,0]);
  cylinder(thumb,o.bronze,.105,.184,[0,.364,0]);
  ball(thumb,o.brass,.151,[0,.518,0]);
  ring(thumb,o.bright,.143,.018,.524,.028,40);
  machine(thumb);
  let slot = [0,2,1].indexOf(current.instrument.slope);
  const sides: [Group, Group] = [group(root, -3.12,.61,1.02),group(root, 3.12,.61,1.02)];
  const point = kit.keep(new MeshBasicMaterial({ color: 0xffedb5 }));
  const lights = [group(root), group(root)];
  for (const light of lights) {
    ball(light, point, .049, [0,0,0]);
    kit.halo(light,0xffdd82,.9,.73,.73,[0,0,.056]);
  }
  let phase = 1, switched = true;
  let fraction = input.instrument.probe;
  let z: readonly number[] = [];
  let upper: [number, number, number][] = [], lower: [number, number, number][] = [];
  function swap(data: Setting) {
    value = data;
    const curve = data.curve;
    const last = nearest(curve.z, limitZ);
    z = curve.z.slice(0,last+1);
    const potentialMax = Math.max(...curve.V_over_rho100.slice(0, last+1));
    const potentialMin = Math.min(...curve.V_over_rho100.slice(0, last+1));
    const excursion = curve.phi_over_Mpl[last]!;
    const peak = Math.max(...curve.w.slice(0,last+1));
    upper = z.map((q,i) => {
      const y = .88 + 1.123 * (1 + curve.w[i]!) / (1 + peak);
      return [along(q / limitZ), y - .207, y];
    });
    lower = z.map((_, i) => {
      const y = .693 + .963 * (curve.V_over_rho100[i]! - potentialMin) / (potentialMax - potentialMin);
      return [along(curve.phi_over_Mpl[i]! / excursion), .478, y];
    });
    history.set(upper);
    potential.set(lower);
    gate.set(data);
    switched = true;
  }
  swap(value);
  return {
    root, rail: sides, probe: reading, subject: gate.anchor,
    sync(f) {
      if (f.app.cosmoCatalog !== current.app.cosmoCatalog || f.instrument.slope !== current.instrument.slope || f.observations !== current.observations) {
        next = field(f)!;
        phase = 0;
        switched = false;
        dial.set(next);
      }
      current = f;
    },
    frame(dt,t) {
      const reduced = current.instrument.reduced;
      const destination = [0,2,1].indexOf(current.instrument.slope);
      const moving = phase < 1 || Math.abs(current.instrument.probe - fraction) > .0002 || Math.abs(destination-slot)>.001;
      slot += (destination-slot)*(reduced ? 1 : 1-Math.exp(-dt*13));
      thumb.position.x = (slot-1)*.81;
      phase = reduced ? 1 : clamp(phase + dt / .84);
      if (!switched && phase >= .5) swap(next);
      shutter.visible = phase < 1;
      const cover = ease(1 - Math.abs(2 * phase - 1));
      shutter.scale.y = .001 + cover;
      shutter.rotation.x = .96 * (1 - cover);
      gate.tick(t);
      const scan = nearest(z, .7 * ((t * .194) % 1));
      history.pulse.value = upper[scan]![0];
      potential.pulse.value = lower[scan]![0];
      fraction += (current.instrument.probe - fraction) * (reduced ? 1 : 1 - Math.exp(-dt * 23));
      probe.position.x = along(fraction);
      const n = nearest(z, fraction * limitZ);
      const [x,,y] = upper[n]!, [xp,,yp] = lower[n]!;
      history.scan.value = x;
      potential.scan.value = xp;
      lights[0]!.position.set(x,y, -.21);
      lights[1]!.position.set(xp,yp,.72);
      return dial.tick(dt, reduced) || moving;
    },
    dispose() { kit.dispose(); },
  };
}
