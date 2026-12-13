import "./flat.css";
import type { FrameInput } from "../app/instrument.ts";
import { field, nearest, stellar } from "../app/observations.ts";
import { seriesNames } from "../app/readout.ts";
import type { PulsarView, TablesView } from "../app/views.ts";
import { el, label } from "./presentation.ts";

const ns = "http://www.w3.org/2000/svg";
const gold = "var(--gold)", blue = "var(--cool)", ink = "var(--ink)", edge = "var(--edge)";
const x0 = 44, width = 632;
const X = (f: number) => x0 + f * width;
const fmt = (n: number) => Number.isFinite(n) ? String(Number(n.toPrecision(5))) : "—";
type XY = [number, number];

class Plot {
  svg = document.createElementNS(ns,"svg");
  constructor(name: string) {
    this.svg.setAttribute("viewBox", "0 0 720 446");
    this.svg.setAttribute("role","img");
    this.svg.setAttribute("aria-label",name);
    this.svg.setAttribute("preserveAspectRatio","xMidYMid meet");
    const defs = this.add("defs",{});
    const brass = this.add("linearGradient",{id:"brass"},defs);
    ["#a96e35","#ffd58b","#c4823a","#fff3cb","#aa7135"].forEach((color,i) => {
      this.add("stop",{offset:i/4,"stop-color":color},brass);
    });
    const surface = this.add("radialGradient",{id:"stellar-core"},defs);
    ["#fff6d9","#ffab41","#b84d24","#205b86","#123150","#53cefa"].forEach((color,i) => {
      this.add("stop",{offset:[0,.21,.43,.69,.93,1][i]!,"stop-color":color},surface);
    });
    for (const [id,color] of [["water",blue],["honey",gold]] as const) {
      const fill = this.add("linearGradient",{id,x1:0,x2:0,y1:0,y2:1},defs);
      this.add("stop",{offset:0,"stop-color":color,"stop-opacity":.38},fill);
      this.add("stop",{offset:1,"stop-color":color,"stop-opacity":.035},fill);
    }
  }

  add<K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string,string|number>, parent: SVGElement = this.svg) {
    const node = document.createElementNS(ns,tag);
    for (const [name,value] of Object.entries(props)) node.setAttribute(name,String(value));
    parent.append(node);
    return node;
  }
  line(x: number,y: number,x2: number,y2: number,color=edge,weight=1) {
    this.add("line",{x1:x,y1:y,x2,y2,stroke:color,"stroke-width":weight});
  }
  point(x: number, y: number, color=gold, r=5) {
    this.add("circle",{cx:x,cy:y,r:r+5,fill:color,opacity:.21});
    this.add("circle",{cx:x,cy:y,r,fill:color,stroke:"var(--paper)","stroke-width":2});
  }
  /** The gold series uses a diamond, so the two series differ in shape as well as colour. */
  diamond(x: number, y: number, r=5, halo=true) {
    const d = (s: number) => `M${x} ${y-s}L${x+s} ${y}L${x} ${y+s}L${x-s} ${y}Z`;
    if (halo) this.add("path",{d:d(1.35*r+6),fill:gold,opacity:.21});
    this.add("path",halo ? {d:d(1.35*r),fill:gold,stroke:"var(--paper)","stroke-width":2} : {d:d(1.35*r),fill:gold});
  }
  text(x: number,y: number,value: string, color=ink,align="start",size=16) {
    const node = this.add("text",{x,y,fill:color,"font-size":size,"text-anchor":align,stroke:"var(--plate)","stroke-width":4,"paint-order":"stroke"});
    node.textContent = value.length > 52 ? value.slice(0,49)+"…" : value;
  }
  linePlot(points: XY[], color: string, base?: number) {
    if (!points.length) return;
    const path = "M" + points.map(([x,y]) => x.toFixed(3) + "," + y.toFixed(3)).join("L");
    if (base !== undefined) this.add("path",{d:path+`L${points.at(-1)![0]},${base}H${points[0]![0]}Z`,fill:color===blue?"url(#water)":"url(#honey)"});
    this.add("path",{d:path,stroke:color,"stroke-linejoin":"round","stroke-width":2.3,fill:"none"});
  }
  grid(top: number, bottom: number, start=x0, length=width) {
    for (let i=0;i<=10;i++) this.line(start+length*i/10,top,start+length*i/10,bottom,"var(--fine)");
    for (let i=0;i<=4;i++) this.line(start,top+(bottom-top)*i/4,start+length,top+(bottom-top)*i/4);
    this.scale(start,bottom,length);
  }
  scale(start: number, y: number, length: number) {
    let ticks = "";
    for (let i=0;i<=100;i++) ticks += "M"+(start+length*i/100)+" "+y+"v"+(i%10===0?10:i%5===0?6:3);
    this.add("path",{d:ticks,stroke:gold,opacity:.72,"stroke-width":.85});
  }
}

function tables(input: FrameInput, view: PulsarView | TablesView) {
  const pulsar = view.chamber === "pulsar";
  const { app,instrument:i } = input;
  const grid = pulsar ? view.grid : view.x;
  const a = pulsar ? view.released : view.a;
  const b = pulsar ? view.stages.find(s => s.id === app.pulsarStage)!.weights : view.b;
  const labels = seriesNames(input)!;
  const plot = new Plot(labels.join(" and ") + ". Relative weights by grid node.");
  const N = grid.length - 1;
  const at = (n: number) => N ? X(n/N) : X(.5);
  const index = Math.round(N*i.probe);
  const max = i.common && pulsar ? Math.max(...view.models.flatMap(m => [...m.pdfM1,...m.marginal])) : Math.max(...a,...b) || 1;
  const Y = (value: number) => 290-213*value/max;
  plot.grid(72,290);
  if (pulsar && (i.common || app.pulsarStage === "official")) {
    const [lo,hi] = (i.common ? view.commonCut : view.hallCut).sourceNodes;
    plot.add("rect",{x:at(lo),y:72,width:at(hi)-at(lo),height:218,fill:gold,opacity:.075});
    plot.add("path",{d:"M"+at(lo)+" 290V64H"+at(hi)+"V290",fill:"none",stroke:gold,"stroke-dasharray":"4 4"});
    plot.text(at(hi)-6,101,lo === 233 ? "Excess across 2.07–2.43 M☉" : "Excess in bins "+lo+"–"+hi,gold,"end",14);
  }
  if (i.common && pulsar) {
    view.models.forEach((m,j) => {
      const color = [blue,gold,ink][j]!;
      plot.text(X(j/3),34,m.name,color);
      plot.linePlot(m.pdfM1.map((value,n) => [at(n),Y(value)]),color);
      plot.linePlot(m.marginal.map((value,n) => [at(n),Y(value)]),color);
    });
  } else {
    for (const [k, row] of [a,b].entries()) {
      const color = k===0 ? blue : gold;
      const name = labels[k]!;
      if (k) plot.diamond(X(1)-5,28,4.4,false);
      else plot.add("circle",{cx:x0+5,cy:28,r:5,fill:blue});
      plot.text(k===0?x0+17:X(1)-17,34,name.length > 21 ? name.slice(0,20)+"…" : name,color,k===0?"start":"end");
      if (input.journey?.board) {
        const board = input.journey.board;
        const counts = k===0 ? board.blue : board.gold;
        const dy = Math.min(34,198/Math.max(...board.blue,...board.gold));
        counts.forEach((v,n) => {
          const x = at(n)+(k===0?-16:16);
          if (k && board.picked===n) plot.add("rect",{x:x-16,y:76,width:32,height:214,fill:gold,opacity:.17});
          for (let j=0;j<v;j++) {
            const y = 284-(j+1)*dy;
            plot.add("rect",{x:x-12,y,width:24,height:dy-2,rx:3,fill:k?"url(#brass)":blue,stroke:"var(--paper)"});
          }
        });
      } else if (N<95) {
        const step = Math.min(30,width/Math.max(1,N));
        let bars = "";
        row.forEach((w,n) => {
          const left = at(n)+(k===0?-.37:.02)*step;
          bars += `M${left} 290V${Y(w)}h${.35*step}V290Z`;
        });
        plot.add("path",{d:bars,fill:color,opacity:.84});
      } else plot.linePlot(row.map((value,n) => [at(n),Y(value)]),color,290);
    }
  }
  if (app.cellMovement) {
    const w = Math.min(54,width/Math.max(1,N));
    for (let j = Math.max(0,index-8);j<=Math.min(N,index+8);j++) {
      plot.add("rect",{x:at(j)-w/2, y:64, width:w,height:226,fill:blue,opacity:j%2?.18:.07,stroke:blue,"stroke-width":.55});
    }
  }
  if (!input.journey?.board) {
    plot.line(at(index),55,at(index),295,ink,1.4);
    if (!i.common) {
      plot.point(at(index),Y(a[index]!),blue);
      plot.diamond(at(index),Y(b[index]!));
    }
  }
  plot.text(x0,320,fmt(grid[0]!));
  plot.text(X(1),320,fmt(grid[N]!),ink,"end");
  plot.text(X(.5),320,(view.unit || "Grid").slice(0,18),ink,"middle");
  const check = app.verdicts[i.common?"detail":"primary"];
  const amount = check?.status==="done" && check.engines?.consensus !== "mismatch" && !app.imported
    ? check.result.display[i.common?"common_minimum_percent_lower":"unmatched_percent_lower"] : undefined;
  const board = input.journey?.board;
  const info = board ? input.journey?.won ? "All units match" : board.picked>=0 ? "Move gold from column "+(board.picked+1) : "Select a gold unit"
    : i.common && pulsar ? view.commonCut.attainedBy+" · Common minimum"
    : fmt(grid[index]!)+"   ·   "+fmt(100*a[index]!)+"%  /  "+fmt(100*b[index]!)+"%";
  plot.text(X(.5),362,info,ink,"middle",17);
  if (amount!==undefined) {
    const limit = pulsar ? 5 : 100;
    const left = 300;
    const span = 307;
    const end = left+span*Number(amount)/limit;
    plot.text(x0,413,"Unmatched  "+amount.replace(/^(\d+\.\d\d).*$/, "$1")+"%",gold);
    plot.line(left,407,left+span,407,edge,7);
    plot.add("rect",{x:left,y:403.5,width:end-left,height:7,fill:"url(#brass)"});
    plot.line(end,397,end,417,gold,2);
    plot.text(X(1),413,limit+"%",ink,"end");
  }
  return plot.svg;
}

function darkEnergy(input: FrameInput) {
  const { curve,mark,gate,capped,bound,limit } = field(input)!;
  const plot = new Plot("Equation of state versus redshift. Potential versus field displacement.");
  const end = nearest(curve.z,.7);
  const sample = nearest(curve.z,input.instrument.probe*.7);
  const z = curve.z.slice(0,end+1);
  const high = Math.max(...curve.V_over_rho100.slice(0,end+1));
  const low = Math.min(...curve.V_over_rho100.slice(0,end+1));
  const wMax = Math.max(...curve.w.slice(0,end+1));
  plot.text(x0,24,"w(z)",gold);
  plot.text(X(1),24,"DESI  z = "+gate.toFixed(3),ink,"end");
  plot.grid(44,142);
  plot.grid(208,304);
  plot.line(X(gate/.7),39,X(gate/.7),148,ink,1.4);
  const first = z.map<XY>((v,n) => [X(v/.7),140-94*(curve.w[n]!+1)/(wMax+1)]);
  const second = z.map<XY>((_,n) => [X(curve.phi_over_Mpl[n]! / curve.phi_over_Mpl[end]!),302-92*(curve.V_over_rho100[n]!-low)/(high-low)]);
  plot.linePlot(first,gold,142);
  plot.point(...first[sample]!);
  plot.text(x0,186,"V(φ) / ρ₁₀₀",blue);
  plot.text(X(1),186,"φ / Mₚ = "+fmt(curve.phi_over_Mpl[sample]!),ink,"end");
  plot.linePlot(second,blue,304);
  plot.point(...second[sample]!,blue);
  const caption = (capped ? "Dial mark " : "Witness Δχ² ") + (mark>=0?"+":"−")+Math.abs(mark).toFixed(2);
  plot.text(x0,355,caption,gold);
  if (bound) plot.text(X(1),355,bound,ink,"end");
  const dial = X(.5+.5*mark/limit);
  plot.scale(x0,389,width);
  plot.line(x0,389,X(1),389,edge,3);
  plot.line(X(.5),389,dial,389,gold,4);
  plot.line(X(.5),375,X(.5),399,ink,2);
  plot.point(dial,389,gold,7);
  plot.text(x0,429,"−"+limit,ink);
  plot.text(X(.5),432,"0",ink,"middle");
  plot.text(X(1),429,"+"+limit,ink,"end");
  return plot.svg;
}

function matter(input: FrameInput) {
  const { bracket,profile,index,radius } = stellar(input)!;
  const plot = new Plot("Pressure by radius and conditional density bracket.");
  const selected = profile.r_km[index]!;
  const radial = selected/radius;
  const cx = 161, cy = 179, r = 108;
  plot.text(x0,34,"r = "+fmt(selected)+" km",gold);
  plot.text(X(1),34,"P = "+fmt(profile.P_MeV_fm3[index]!)+" MeV/fm³",blue,"end");
  plot.add("circle",{cx,cy,r,fill:"url(#stellar-core)"});
  for (let n=0;n<profile.r_km.length;n+=4) {
    const f = profile.r_km[n]! / radius;
    plot.add("circle",{cx,cy,r:r*f,fill:"none",stroke:"#fff5da",opacity:.12+.3*profile.P_MeV_fm3[n]!/269});
  }
  plot.add("circle",{cx,cy,r:r+7,stroke:"url(#brass)",fill:"none","stroke-width":4});
  plot.add("circle",{cx,cy,r:r*radial,stroke:"#fff4de",fill:"none","stroke-width":2.4});
  plot.line(cx,cy,cx+r,cy,"#fff4de",1.5);
  plot.point(cx+r*radial,cy);
  plot.grid(77,277,319,357);
  const points = profile.r_km.map<XY>((v,j)=>[319+357*v/radius,277-190*profile.P_MeV_fm3[j]!/269]);
  plot.linePlot(points,blue,277);
  plot.line(points[index]![0],77,points[index]![0],277,gold);
  plot.point(...points[index]!);
  plot.text(319,311,"0 km",ink);
  plot.text(X(1),311,fmt(radius)+" km",ink,"end");
  const place = (q: number) => X((q-bracket.previous.lo)/(bracket.previous.hi-bracket.previous.lo));
  const lo = place(bracket.bracket.lo), hi = place(bracket.bracket.hi);
  plot.scale(x0,360,width);
  plot.line(x0,360,X(1),360,edge,6);
  plot.line(lo,360,hi,360,gold,9);
  for (const [x,d] of [[lo,-1],[hi,1]] as const) {
    plot.add("path",{d:`M${x} 336h${d*6}v14h${d*13}v18h${-d*19}Z`,fill:"url(#brass)",stroke:gold});
  }
  plot.text(X(.5),413,"n* / nₛₐₜ   ["+bracket.bracketText.join(", ")+"]",gold,"middle",18);
  return plot.svg;
}

/** Convert plot coordinates to the sample selected by the inspection slider. */
export function probeAt(input: FrameInput, x: number, y: number) {
  const unit = (v:number) => Math.min(1,Math.max(0,v));
  const star = stellar(input);
  if (star) {
    const fraction = x<300 ? Math.hypot(x-161,y-179)/108 : (x-319)/357;
    return nearest(star.profile.r_km,unit(fraction)*star.radius)/(star.profile.r_km.length-1);
  }
  const f = unit((x-x0)/width);
  const energy = field(input);
  if (energy && y>=192 && y<=328) {
    const {curve} = energy;
    const end = nearest(curve.z,.7);
    const phi = curve.phi_over_Mpl[end]! * f;
    // Field displacement can decrease with increasing redshift.
    let best = 0;
    for (let n=1;n<=end;n++) {
      if (Math.abs(curve.phi_over_Mpl[n]!-phi)<Math.abs(curve.phi_over_Mpl[best]!-phi)) best = n;
    }
    return unit(curve.z[best]! / .7);
  }
  return f;
}

export function flat(input: FrameInput) {
  const view = input.view;
  const chart = view?.chamber === "qcd" ? matter(input)
    : view?.chamber === "cosmology" ? darkEnergy(input)
    : view ? tables(input,view) : label("p",input.app.userTables.status === "error" ? "Choose a valid table." : "Loading measurements…");
  el("flat-panel").replaceChildren(chart);
}
