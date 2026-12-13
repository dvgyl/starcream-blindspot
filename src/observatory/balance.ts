import { BoxGeometry, Color, MeshBasicMaterial, ShaderMaterial, Vector3 } from "three";
import type { Group } from "three";
import type { Board } from "../app/journey.ts";
import type { FrameInput } from "../app/instrument.ts";
import { xAt, streams } from "./blades.ts";
import { tracks } from "./carriage.ts";
import type { Apparatus } from "./carriage.ts";
import { caliper, Kit, surround } from "./fixtures.ts";
import { clamp, ease } from "./motion.ts";
import { finish, surface } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { block, cylinder, fillet, group, machine, part, ring, turn } from "./parts.ts";

function glass(kit: Kit, color: number) {
  return kit.keep(new ShaderMaterial({
    uniforms: { shade: {value:new Color(color)} },
    vertexShader:surface,
    fragmentShader: /* glsl */ `
      uniform vec3 shade;
      varying vec3 vWorld,vN;
      varying vec2 vUv;
      void main(){
        vec3 n=normalize(vN),eye=normalize(cameraPosition-vWorld);
        vec3 r=reflect(-eye,n);
        float edge=1.-max(dot(n,eye),0.);
        float face=pow(max(0.,dot(r,normalize(vec3(.99,.59,.58)))),20.);
        float slice=cos(62.83*vUv.x);
        float facet=pow(.5+.5*sin(91.*vUv.x+1.8*n.y+2.3*eye.x),1.7);
        float band=pow(max(0.,sin(14.*r.x+2.*r.z+vWorld.y)),7.);
        float light=.16+.44*facet+.13*slice+.54*edge*edge+.32*band;
        vec3 c=shade*light;
        c+=vec3(1.,.98,.91)*(.36*band+.43*facet*facet*edge+.03*slice+face);
        c+=shade*pow(max(.0,1.-abs(n.y)),6.)*.77;
        gl_FragColor=vec4(c,1.);
        ${finish}
      }`,
  }));
}

function counter(parent: Group, o: Optics, gem: ShaderMaterial, gold: boolean) {
  const weight = group(parent);
  turn(weight,gem,[
    [0,-.207],[.176,-.201],[.257,-.132],[.287,-.061],[.286,.069],
    [.247,.142],[.162,.192],[.076,.198],[0,.197],
  ],20);
  cylinder(weight,gold?o.brass:o.steel,.298,.068,[0,-.134,0],48);
  cylinder(weight,o.lacquer,.295,.021,[0,-.14,0],48);
  fillet(weight,gold?o.light:o.inlay,.298,.007,-.156,40);
  fillet(weight,gold?o.bright:o.steel,.249,.017,.139,40);
  ring(weight,gold?o.brass:o.steel,.139,.053,.194,.015,36);
  machine(weight);
  return weight;
}

/** A counter represents one whole unit. The two ranks stay separate from the practice table. */
export function balance(root: Group, o: Optics, first: FrameInput, initial: Board): Apparatus {
  const kit=new Kit();
  const blue = glass(kit,0x1aa9ea), gold = glass(kit,0xfd981e);
  const cyan = kit.keep(new MeshBasicMaterial({color:new Color(.12,1.29,2.58)}));
  const clear = kit.keep(new MeshBasicMaterial({visible:false}));
  const n = initial.gold.length;
  const x = (i: number) => xAt(i/(n-1));
  const back = -.57, front = .55;
  const deck = group(root);
  tracks(root,o,7.63);
  const rack = caliper(root,o,[0,.01,2.12],4.16);
  const hoop = surround(root,o,2.65,[0,.49,-1.43],Math.PI*1.07);
  hoop.rotation.x-=.18;
  const base = group(deck);
  block(base,o.bronze,[7.01,.32,.86],[0,.609,back],.06);
  block(base,o.lacquer,[6.98,.138,.83],[0,.78,back],.034);
  block(base,o.brass,[6.99,.048,.79],[0,.859,back],.017);
  const seats = Array.from({length:n},(_,i)=>{
    for (const rear of [true,false]) {
      const z=rear?back:front, h=rear?.87:.46;
      cylinder(base,o.bronze,.35,.102,[x(i),h+.042,z]);
      cylinder(base,o.lacquer,.334,.108,[x(i),h+.074,z]);
      ring(base,rear?o.steel:o.brass,.315,.038,h+.135,.031,44).position.setX(x(i));
      base.children.at(-1)!.position.z=z;
      cylinder(base,rear?cyan:o.inlay,.169,.018,[x(i),h+.136,z]);
      cylinder(base,o.ink,.135,.022,[x(i),h+.138,z]);
    }
    const glow = group(deck,x(i),.612,front);
    ring(glow,o.light,.344,.029,0,.037,48);
    kit.halo(glow,0xffbc44,.65,1.61,.85,[0,.18,.05]);
    const handle=part(deck,new BoxGeometry(.84*6.35/(n-1),1,.78),clear,x(i),.89,front);
    handle.userData={handle:"token",direction:i};
    return { glow,handle };
  });
  machine(base);
  const backCounters: Group[][] = initial.blue.map(count=>Array.from({length:count},()=> counter(deck,o,blue,false)));
  const movable = Array.from({length:initial.gold.reduce((sum,v)=>sum+v,0)},()=>counter(deck,o,gold,true));
  const pool = [...movable];
  const columns = initial.gold.map(count=>pool.splice(0,count));
  const ribbons=streams(deck,o,kit);
  const left=group(deck,x(0),.64,front),right=group(deck,x(n-1),.64,front);
  kit.halo(deck,0x45a4fd,.24,7.13,4.31,[0,1.82,-1.26]);
  kit.halo(deck,0xffb442,.18,6.7,2.12,[0,.91,.23]);
  const streak = Array.from({length: 9},(_,i) => kit.halo(deck,0xffad31,.58, .44-i*.034, .44-i*.034,[0,0,0]));
  const beacon=kit.halo(deck,0xffcd66,.63,1.64,1.64,[0,0,0]);
  let f=first,board=initial;
  let rise=0, spread=1, target=1;
  let drag: {index:number; position:number} | undefined;
  let airborne: {chip:Group; origin:Vector3; age:number} | undefined;
  const height = (b: Board) => Math.min(.476,2.59/Math.max(...b.gold));
  const update=(next: FrameInput) => {
    const b = next.journey!.board!;
    if (b.gold!==board.gold) {
      const from=b.gold.findIndex((v,i)=>v<board.gold[i]!);
      const to=b.gold.findIndex((v,i)=>v>board.gold[i]!);
      if (from>=0 && to>=0 && b.gold[from]===board.gold[from]!-1 && b.gold[to]===board.gold[to]!+1 &&
          b.gold.every((value,i)=>i===from||i===to||value===board.gold[i])) {
        const chip=columns[from]!.pop()!;
        airborne={chip,origin:chip.position.clone(),age:0};
        columns[to]!.push(chip);
      } else {
        let serial=0;
        for (let i=0;i<n;i++) columns[i]=movable.slice(serial,serial+=b.gold[i]!);
        airborne=undefined;
      }
    }
    const v=next.app.verdicts.primary;
    const verified=v?.status==="done"&&v.engines?.consensus!=="mismatch"?v:undefined;
    if (verified) target=clamp(Number(verified.result.display.unmatched_percent_lower)/30);
    ribbons.update(verified?.diagram,b.blue.map(v=>.58+.476*v),b.gold.map(v=>.145+height(b)*v),front);
    f=next;
    board=b;
  };
  const destination = new Vector3();
  return {
    root, rail:[left,right], sync:update,
    drag(index,position) { drag=position===undefined?undefined:{index,position}; },
    frame(dt,t) {
      const reduced=f.instrument.reduced;
      const speed=reduced?1:1-Math.exp(-dt*17);
      rise=reduced?1:clamp(rise+dt/.57);
      spread+=(target-spread)*speed;
      rack.set(.5-spread/2,.5+spread/2);
      let moving=!!airborne || !!drag || rise<1 || Math.abs(target-spread)>.0001;
      const dy=height(board);
      beacon.visible=false;
      for (const light of streak) light.visible = false;
      backCounters.forEach((stack,i)=>{
        stack.forEach((token,j)=>token.position.set(x(i),1.238+.476*j,back));
      });
      if (airborne) airborne.age=reduced?1:clamp(airborne.age+dt/.62);
      columns.forEach((stack,i)=>{
        const picked=(drag?.index??board.picked)===i;
        const seat=seats[i]!;
        seat.glow.visible=picked || (drag!==undefined && Math.round(drag.position*(n-1))===i);
        seat.handle.scale.y=Math.max(.58,.14+stack.length*dy);
        seat.handle.position.y=.525+seat.handle.scale.y*.5;
        for (const [j,chip] of stack.entries()) {
          const top=picked && j===stack.length-1;
          const above=top?.31+.047*Math.sin(t*3.42):0;
          destination.set(x(i),.624+(j+.5)*dy+above,front);
          chip.scale.y=dy/.476;
          if (top && drag) {
            chip.position.set(xAt(drag.position),2.93,front+.23);
          } else if (airborne?.chip===chip) {
            const { origin, age } = airborne;
            const h = 4 * age * (1 - age);
            const lift = 1.21 + .17 * Math.abs(destination.x-origin.x);
            chip.position.lerpVectors(origin,destination,age);
            chip.position.y+=h*lift;
            chip.position.z+=h*.32;
            streak.forEach((light,i) => {
              const s = Math.max(0,age-(i+1)*.023);
              light.visible = age < 1 && s > 0;
              light.position.lerpVectors(origin,destination,s);
              light.position.y += 4*s*(1-s)*lift;
              light.position.z += 4*s*(1-s)*.32;
            });
            chip.rotation.z=h*.19*Math.sign(airborne.origin.x-destination.x);
          } else if (rise<1 || reduced) chip.position.copy(destination);
          else if (chip.position.distanceToSquared(destination)>.000001) {
            chip.position.lerp(destination,speed);
            moving=true;
          }
          if (top || airborne?.chip===chip) {
            beacon.visible=true;
            beacon.position.copy(chip.position);
          }
        }
      });
      if (airborne?.age===1) airborne=undefined;
      deck.scale.y=.001+.999*ease(rise);
      ribbons.frame(reduced,!!f.journey?.won);
      return moving;
    },
    dispose() { kit.dispose(); },
  };
}
