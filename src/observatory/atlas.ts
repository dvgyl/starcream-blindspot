import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Line, OrthographicCamera,
  PlaneGeometry, QuadraticBezierCurve3, Scene, ShaderMaterial, Vector3,
} from "three";
import type { WebGLRenderer } from "three";
import { atlasLayout, flightSeconds, initialJourney, progressIn } from "../app/journey.ts";
import type { Journey } from "../app/journey.ts";
import { binary, ringWorld, spiral, sun } from "./celestial.ts";
import { Kit } from "./fixtures.ts";
import { clamp, ease } from "./motion.ts";
import { finish } from "./optics.ts";
import { at, group, part, release } from "./parts.ts";
import { orbitSky } from "./space.ts";

function flightPath(scene: Scene, kit: Kit, time: {value:number}, index: number) {
  const lit={value:0};
  const material=kit.keep(new ShaderMaterial({
    uniforms:{time,lit,offset:{value:index*.32}},
    vertexShader: /* glsl */ `
      attribute float distanceAlong;
      varying float s;
      void main(){s=distanceAlong;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `
      varying float s;
      uniform float time,lit,offset;
      void main(){
        float tail=exp(-fract(time*.286+offset-s)*11.);
        float alpha=.54+.36*lit+.69*tail;
        vec3 color=mix(vec3(.45,.56,.81),vec3(1.,.62,.22),lit);
        color+=vec3(1.,.79,.56)*tail;
        gl_FragColor=vec4(color,alpha*smoothstep(.12,.3,s)*(1.-smoothstep(.72,.91,s)));
        ${finish}
      }`,
    depthWrite:false,transparent:true,blending:AdditiveBlending,
  }));
  const path=new QuadraticBezierCurve3();
  const n=128;
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(new Float32Array(n*3),3));
  geometry.setAttribute("distanceAlong",new Float32BufferAttribute(Array.from({length:n},(_,i)=>i/(n-1)),1));
  const line=at(scene,new Line(geometry,material));
  line.frustumCulled=false;
  const spark=kit.halo(scene,0xffcf8e,.98,15,15,[0,0,-2]);
  const glint=kit.halo(scene,0xffefdf,1.2,4.5,4.5,[0,0,-1]);
  return {
    place(a: Vector3,b: Vector3,stacked:boolean) {
      path.v0.set(a.x,a.y,-200);
      path.v2.set(b.x,b.y,-200);
      path.v1.lerpVectors(path.v0,path.v2,.48);
      if (stacked && index===1) path.v1.x+=.25*Math.abs(a.y-b.y);
      else path.v1.y+=Math.abs(a.x-b.x)*(stacked?.18:.21);
      const attr=geometry.getAttribute("position");
      for (let i=0;i<n;i++) {
        const p=path.getPoint(i/(n-1));
        attr.setXYZ(i,p.x,p.y,p.z);
      }
      attr.needsUpdate=true;
    },
    update(cleared:boolean) {
      lit.value=Number(cleared);
      const t=(time.value*.286+index*.32)%1;
      path.getPoint(t,spark.position);
      glint.position.copy(spark.position);
      glint.scale.setScalar(.98*Math.sin(Math.PI*t));
      spark.scale.setScalar(2.11*Math.sin(Math.PI*t));
    },
  };
}

export function skyAtlas() {
  const scene = new Scene();
  const kit = new Kit();
  const camera = new OrthographicCamera(0,1,1,0,.1,5000);
  camera.position.z=2000;
  const sky = orbitSky(true);
  const time={value:0}, scale={value:1}, rush={value:0};
  const skyMat=kit.keep(new ShaderMaterial({
    uniforms:{image:{value:sky.sky},time,rush,focus:{value:new Color(.5,.5,0)}},
    vertexShader:"varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,1.,1.);}",
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      uniform sampler2D image;
      uniform vec3 focus;
      uniform float rush,time;
      void main() {
        vec2 d=coord-focus.xy;
        vec2 p=focus.xy+d*(1.-rush*.36);
        p = p*.957+.0215 + .019*vec2(sin(time*.103),cos(time*.159));
        vec3 color=texture2D(image,p).rgb/.68;
        if(rush>.001) {
          for(int i=1;i<=6;i++) color+=texture2D(image,p-d*float(i)*rush*.016).rgb*.39;
        }
        color*=.73+.18*sin(coord.y*3.14159);
        vec3 dust=color*color;
        gl_FragColor=vec4(dust,1.);
        ${finish}
      }`,
    depthWrite:false,depthTest:false,
  }));
  const background=part(scene,new PlaneGeometry(2,2),skyMat);
  background.frustumCulled=false;
  background.renderOrder=-1000;
  const bodies=[binary,spiral,sun,ringWorld].map((build)=>{
    const mount=group(scene);
    const paint=build(mount,kit,time,scale);
    const glow=kit.halo(mount,0xffbc4c,.32,5.7,5.7,[0,0,-2.2]);
    const light=kit.halo(mount,0x88baff,.17,5.4,5.4,[0,0,-2.3]);
    return { mount,paint,glow,light,focus:0 };
  });
  const routes=[0,1,2].map(i=>flightPath(scene,kit,time,i));
  let width=0,height=0,radius=1;
  let flight=0,arrival=0;
  return {
    reset() {
      flight=arrival=0;
      skyMat.uniforms.focus!.value.setRGB(.5,.5,0);
    },
    compile(renderer: WebGLRenderer) { return renderer.compileAsync(scene,camera); },
    prepare(renderer: WebGLRenderer, w: number, h: number, ratio: number) {
      // Compilation alone leaves the buffers and the sky texture empty. Draw once
      // while the canvas is detached, then rewind the entrance animation.
      this.render(renderer, w, h, ratio, initialJourney, 0, true);
      this.reset();
    },
    render(renderer: WebGLRenderer,w: number,h: number,ratio: number,journey: Journey,dt: number,reduced:boolean) {
      if (w!==width || h!==height) {
        width=w; height=h;
        const layout=atlasLayout(w,h);
        radius=layout.radius;
        camera.top=h;
        camera.right=w;
        camera.updateProjectionMatrix();
        sky.capture(renderer,camera,w/h,h);
        bodies.forEach((b,i)=>{
          const point=layout.points[i]!;
          b.mount.position.set(point.x,h-point.y,0);
        });
        routes.forEach((route,i)=>route.place(bodies[i]!.mount.position,bodies[i+1]!.mount.position,layout.stacked));
      }
      if (!reduced) time.value+=dt;
      arrival=reduced?1:clamp(arrival+dt/.93);
      flight=journey.landing<0||reduced?0:clamp(flight+dt/flightSeconds);
      const blend=flight*flight*flight;
      const destination=bodies[journey.landing]?.mount.position;
      const entry = 1-ease(arrival);
      const bend = Math.sin(flight*Math.PI);
      rush.value=blend+.48*entry;
      const zoom=1+blend*7.7+entry*.91;
      if (destination) {
        skyMat.uniforms.focus!.value.setRGB(destination.x/w,destination.y/h,0);
        camera.position.set((destination.x-.5*w)*(1-1/zoom), (destination.y-.5*h)*(1-1/zoom),2000);
      } else camera.position.set(0,0,2000);
      camera.position.x+=w*(.088*bend-.05*entry);
      camera.position.y+=h*.08*bend;
      camera.rotation.z=.112*entry-.083*bend;
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      scale.value=ratio*radius/79*zoom;
      for (const [index,b] of bodies.entries()) {
        const reached=progressIn(journey.progress,index)===15;
        b.focus+=(Number(journey.focus===index)-b.focus)*(reduced?1:1-Math.exp(-dt*10.5));
        b.mount.scale.setScalar(radius*(.81+.19*ease(arrival))*(1+.125*b.focus));
        b.glow.visible=reached;
        b.light.scale.setScalar(.01+b.focus);
        b.paint(time.value);
        routes[index]?.update(reached);
      }
      renderer.render(scene,camera);
    },
    dispose() { kit.dispose(); release(scene); sky.dispose(); },
  };
}
