import { BoxGeometry, Group } from "three";
import type { FrameInput } from "../app/instrument.ts";
import { stellar } from "../app/observations.ts";
import type { QcdView } from "../app/views.ts";
import { tracks } from "./carriage.ts";
import type { Apparatus } from "./carriage.ts";
import { caliper, Kit, slider, surround } from "./fixtures.ts";
import { clamp, ease, settle } from "./motion.ts";
import type { Optics } from "./optics.ts";
import { ball, block, cylinder, fillet, group, HALF, instances, knurl, machine, ring, rod, TAU } from "./parts.ts";
import { ribbon } from "./ribbon.ts";
import { perKm, star } from "./star.ts";

function gimbals(mount: Group, o: Optics) {
  const outer = surround(mount, o, 1.624, [0,0,0]);
  outer.rotation.set(HALF-.22, -.18, -.34, "ZXY");
  const middle = group(mount);
  middle.rotation.set(.46, -.21, -.46);
  ring(middle, o.brass, 1.51, .088, 0, .079, 128);
  fillet(middle, o.bright, 1.54, .012, .043);
  fillet(middle, o.bronze, 1.47, .011, -.038);
  machine(middle);
  instances(middle, new BoxGeometry(), o.ink, 136, (p,i) => {
    const a = i*TAU/136;
    p.scale.set(.011,.005,i % 4 === 0 ? .062 : .026);
    p.rotation.y = a;
    p.position.set(Math.sin(a)*1.513,.041,Math.cos(a)*1.513);
  });
  const inner = group(mount);
  inner.rotation.set(HALF, .17, -.86, "XZY");
  ring(inner,o.bronze,1.374,.061,0,.074);
  fillet(inner,o.bright,1.398,.012,.027);
  fillet(inner,o.bright,1.362,.009,-.027);
  machine(inner);
  const supports = group(mount);
  for (const s of [-1,1]) {
    const x = s * 1.779;
    const bearing = group(supports,x,0,0);
    bearing.rotation.z = HALF;
    cylinder(bearing,o.steel,.102,.607,[0,0,0]);
    cylinder(bearing,o.bronze,.215,.217,[0,0,0]);
    cylinder(bearing,o.brass,.197,.138,[0,-.122*s,0]);
    knurl(bearing,o.bright,.199,.102,-.122*s,64);
    cylinder(bearing,o.gunmetal,.136,.067,[0,-.213*s,0],12);
    machine(bearing);
    cylinder(supports,o.brass,.088,1.473,[x,-.753,0]);
    cylinder(supports,o.bronze,.118,.882,[x,-1.022,0]);
    for (const y of [-1.37,-.64,-.56]) ring(supports,o.bright,.119,.051,y,.05,32);
    cylinder(supports,o.brass,.196,.19,[x,-1.417,0]);
    for (const z of [-.65,.65]) rod(supports,o.steel,.033,[x,-.588,0],[x,-1.5,z],8);
  }
  machine(supports);
  return { middle, inner };
}

function panels(root: Group, o: Optics, kit: Kit, view: QcdView) {
  const left = group(root, -2.617, .499, -.69);
  const right = group(root, 2.637, .499, -.69);
  left.rotation.y = .411;
  right.rotation.y = -.439;
  for (const side of [left,right]) {
    const box = group(side);
    block(box,o.lacquer,[1.79,1.56,.063],[0,.79,-.198],.041);
    for (const s of [-1,1]) {
      block(box,o.brass,[.053,1.629,.128],[s*.887,.793,-.181],.023);
      block(box,o.brass,[1.786,.045,.122],[0,.79+s*.779,-.18],.018);
      for (let j = 0; j < 4; j++) block(box,o.gunmetal,[j % 2 ? .006 : 1.71,j % 2 ? 1.47 : .007,.005],
        [j % 2 ? s*.188*j : 0,j % 2 ? .79 : .79+s*.188*j,-.162]);
    }
    machine(box);
    instances(box, new BoxGeometry(), o.inlay, 65, (p,i) => {
      p.position.set((i/64-.5)*1.69, .064, -.154);
      p.scale.set(.008, i%8 ? .022 : .061, .006);
    });
  }
  const band = ribbon(left,o,kit,0x63d7e1,.16,.051,.026);
  const eos = ribbon(left,o,kit,0xffae42,.058,.199);
  const pressure = ribbon(right,o,kit,0x4ac2ea,.16,.056);
  const cap = ribbon(right,o,kit,0xffce77,.031,.17);
  const dx = (n: number) => ((n - 1.1) / .9 - .5) * 1.626;
  const px = (fraction: number) => (fraction - .5) * 1.626;
  const py = (p: number) => .131 + p * 1.32 / 269;
  const ey = (p: number) => .11 + p * 1.34 / 33;
  band.set(view.band.low.n_over_nsat.map((n,i) => [dx(n), ey(view.band.low.P_MeV_fm3[i]!), ey(view.band.high.P_MeV_fm3[i]!) ]));
  const cursor = group(right);
  ball(cursor, o.light, .043, [0,0,0]);
  kit.halo(cursor,0xfed082,.81,.441,.441,[0,0,.018]);
  const guide = block(right, o.inlay, [.009,1.422,.019], [0,.785,.18]);
  return {
    set({ bracket, profile, radius }: NonNullable<ReturnType<typeof stellar>>) {
      eos.set(bracket.eos.n_over_nsat.map((n,i) => {
        const y = ey(bracket.eos.P_MeV_fm3[i]!);
        return [dx(n), y-.019, y+.019];
      }));
      pressure.set(profile.r_km.map((r,i) => [px(r/radius), .1, py(profile.P_MeV_fm3[i]!)]));
      cap.set(profile.r_km.map((r,i) => {
        const y = py(profile.P_MeV_fm3[i]!);
        return [px(r/radius), y-.013, y+.013];
      }));
    },
    inspect(fraction: number, pressureValue: number) {
      const x = px(fraction);
      cursor.position.set(x,py(pressureValue),.21);
      guide.position.x = x;
    },
  };
}

export function qcd(root: Group, o: Optics, first: FrameInput, view: QcdView): Apparatus {
  const kit = new Kit();
  let current = first;
  let data = stellar(first)!;
  tracks(root,o,7.67);
  const mount = group(root,0,1.943,.114);
  const sphere = star(mount,o,kit,data.profile);
  const { middle, inner } = gimbals(mount,o);
  const panelsOnBench = panels(root,o,kit,view);
  panelsOnBench.set(data);
  const knob = slider(root,o,[0,.546,1.206]);
  const left = group(root,-1.441,.55,1.206);
  const right = group(root,1.441,.55,1.206);
  rod(root,o.steel,.041,[-1.64,.506,1.206],[1.64,.506,1.206]);
  for (const s of [-1,1]) block(root,o.brass,[.152,.178,.354],[s*1.592,.47,1.087],.024);
  const gauge = caliper(root,o,[-.866,.003,2.21],3.28);
  for (const s of [-1,1]) block(gauge.rack,o.inlay,[.013,.008,.434],[s*1.38,.283,-.016]);
  const ghosts = [-1,1].map(s => {
    const ghost = group(gauge.rack,1.38*s,0,0);
    block(ghost,o.glass,[.21,.35,.39],[.106*s,.46,.018],.022);
    block(ghost,o.amber,[.053,.439,.14],[.027*s,.52,-.194]);
    return ghost;
  });
  const reading = group(gauge.rack,0,.149,.49);
  const surface = group(mount,-2.483,.686,-.508);
  let aperture = data.profile.r_km[data.index]! / data.radius;
  let progress = 0;
  let massTime = 1;
  let radius = data.radius, previousRadius = radius;
  const adjust = () => {
    const { bracket, previous } = data.bracket;
    const length = previous.hi - previous.lo;
    const a = (bracket.lo-previous.lo)/length;
    const b = (bracket.hi-previous.lo)/length;
    const p = settle(progress, .096);
    for (const ghost of ghosts) ghost.visible = p > .1;
    gauge.set(a*p,1-(1-b)*p);
  };
  return {
    root, subject: surface, probe: reading, rail: [left,right],
    enter() { progress = -.68; },
    sync(f) {
      const next = stellar(f)!;
      if (data.bracket !== next.bracket) progress = 0;
      if (data.profile !== next.profile) {
        previousRadius = radius;
        massTime = 0;
        sphere.update(next.profile);
        panelsOnBench.set(next);
      }
      data = next;
      current = f;
    },
    frame(dt,t) {
      const { profile, index } = data;
      const target = profile.r_km[index]! / data.radius;
      const reduced = current.instrument.reduced;
      const moving = progress < 1 || Math.abs(aperture-target) > .0001 || massTime < 1;
      progress = reduced ? 1 : Math.min(1,progress + dt/1.12);
      massTime = reduced ? 1 : clamp(massTime + dt/.51);
      radius = previousRadius + ease(massTime)*(data.radius-previousRadius);
      aperture += (target-aperture)*(reduced ? 1 : 1-Math.exp(-dt*10));
      sphere.frame.scale.setScalar(radius*perKm);
      sphere.slice(aperture);
      middle.rotation.z = -.59+aperture*.36+.19*Math.sin(t*.49);
      inner.rotation.z = -.75-aperture*.42+.133*Math.cos(t*.68);
      knob.position.x = (aperture-.5)*2.882;
      const n = Math.round(aperture*(profile.r_km.length-1));
      panelsOnBench.inspect(aperture,profile.P_MeV_fm3[n]!);
      adjust();
      return moving;
    },
    dispose() { kit.dispose(); },
  };
}
