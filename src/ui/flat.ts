import type { FrameInput } from "../app/instrument.ts";
import { field, nearest, stellar } from "../app/observations.ts";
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
    this.svg.setAttribute("viewBox", "0 0 720 376");
    this.svg.setAttribute("role","img");
    this.svg.setAttribute("aria-label",name);
    this.svg.setAttribute("preserveAspectRatio","xMidYMid meet");
    const defs = this.add("defs",{});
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
    this.add("circle",{cx:x,cy:y,r,fill:color,stroke:"var(--paper)","stroke-width":2});
  }
  text(x: number,y: number,value: string, color=ink,align="start",size=16) {
    const node = this.add("text",{x,y,fill:color,"font-size":size,"text-anchor":align});
    node.textContent = value.length > 52 ? value.slice(0,49)+"…" : value;
  }
  linePlot(points: XY[], color: string, base?: number) {
    if (!points.length) return;
    const path = "M" + points.map(([x,y]) => x.toFixed(3) + "," + y.toFixed(3)).join("L");
    if (base !== undefined) this.add("path",{d:path+`L${points.at(-1)![0]},${base}H${points[0]![0]}Z`,fill:color===blue?"url(#water)":"url(#honey)"});
    this.add("path",{d:path,stroke:color,"stroke-linejoin":"round","stroke-width":2.3,fill:"none"});
  }
  grid(top: number, bottom: number) {
    for (let i=0;i<=10;i++) this.line(X(i/10),top,X(i/10),bottom,"var(--fine)");
    for (let i=0;i<=4;i++) this.line(x0,top+(bottom-top)*i/4,X(1),top+(bottom-top)*i/4);
  }
}

function tables(input: FrameInput, view: PulsarView | TablesView) {
  const pulsar = view.chamber === "pulsar";
  const { app,instrument:i } = input;
  const grid = pulsar ? view.grid : view.x;
  const a = pulsar ? view.released : view.a;
  const b = pulsar ? view.stages.find(s => s.id === app.pulsarStage)!.weights : view.b;
  const labels = pulsar ? ["Released","Marginal"] as const : view.labels;
  const plot = new Plot(labels.join(" and ") + ". Relative weights by grid node.");
  const N = grid.length - 1;
  const at = (n: number) => N ? X(n/N) : X(.5);
  const index = Math.round(N*i.probe);
  const max = Math.max(...a,...b) || 1;
  const Y = (value: number) => 290-213*value/max;
  plot.grid(64,290);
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
      plot.text(k===0?x0:X(1),34,labels[k]!.slice(0,29),color,k===0?"start":"end");
      if (N<95) {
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
  plot.line(at(index),55,at(index),295,ink,1.5);
  plot.point(at(index),Y(a[index]!),blue);
  plot.point(at(index),Y(b[index]!));
  plot.text(x0,320,fmt(grid[0]!));
  plot.text(X(1),320,fmt(grid[N]!),ink,"end");
  plot.text(X(.5),320,view.unit || "Grid",ink,"middle");
  const detail = app.verdicts.detail;
  const amount = i.common && detail?.status === "done" ? detail.result.display.common_minimum_percent_lower : undefined;
  const info = amount ? "DMX3.0 · "+amount+"% minimum" : `Node ${index}   ·   ${fmt(grid[index]!)}   ·   ${fmt(100*a[index]!)}%  /  ${fmt(100*b[index]!)}%`;
  plot.text(X(.5),361,info,gold,"middle",17);
  return plot.svg;
}

function darkEnergy(input: FrameInput) {
  const { curve,mark,gate,capped,bound } = field(input)!;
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
  plot.text(X(.5),354,caption+(bound?"   ·   "+bound:""),gold,"middle",18);
  return plot.svg;
}

function matter(input: FrameInput) {
  const { bracket,profile,index,radius } = stellar(input)!;
  const plot = new Plot("Pressure by radius and conditional density bracket.");
  plot.text(x0,31,"Pressure · MeV/fm³",blue);
  plot.text(X(1),31,"R = "+fmt(radius)+" km",ink,"end");
  plot.grid(56,245);
  const points = profile.r_km.map<XY>((v,j)=>[X(v/radius),244-182*profile.P_MeV_fm3[j]!/269]);
  plot.linePlot(points,blue,245);
  plot.point(...points[index]!);
  plot.line(points[index]![0],56,points[index]![0],245,gold);
  plot.text(x0,276,"r = "+fmt(profile.r_km[index]!)+" km");
  plot.text(X(1),276,"P = "+fmt(profile.P_MeV_fm3[index]!),blue,"end");
  const place = (q: number) => X((q-bracket.previous.lo)/(bracket.previous.hi-bracket.previous.lo));
  plot.line(x0,306,X(1),306,edge,6);
  plot.line(place(bracket.bracket.lo),306,place(bracket.bracket.hi),306,gold,6);
  plot.text(X(.5),350,"n* / nₛₐₜ   ["+bracket.bracketText.join(", ")+"]",gold,"middle",18);
  return plot.svg;
}

export function flat(input: FrameInput) {
  const view = input.view;
  const chart = view?.chamber === "qcd" ? matter(input)
    : view?.chamber === "cosmology" ? darkEnergy(input)
    : view ? tables(input,view) : label("p",input.app.userTables.status === "error" ? "Choose a valid table." : "Loading measurements…");
  el("flat-panel").replaceChildren(chart);
}
