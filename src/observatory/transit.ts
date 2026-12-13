import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, LineSegments, ShaderMaterial } from "three";
import type { Group } from "three";
import { finish, randomSequence } from "./optics.ts";
import type { Optics } from "./optics.ts";
import { at, TAU } from "./parts.ts";

/** Stretch the near stars along the direction of travel. Leave the centre clear. */
export function transit(parent: Group, o: Optics) {
  const random = randomSequence(2016);
  const vertices = [];
  for (let i=0;i<580;i++) {
    const a = TAU*random();
    const depth = random();
    vertices.push(a,depth,0,a,depth,1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
  const speed = { value:0 }, aspect = { value:1 };
  const mat = o.keep(new ShaderMaterial({
    uniforms: { speed, aspect, t:o.time },
    vertexShader: /* glsl */ `
      uniform float speed,aspect,t;
      varying float alpha,amber;
      void main() {
        float u = fract(position.y + .77*t);
        float z = u + position.z*speed*.105;
        vec2 heading = vec2(cos(position.x)/aspect,sin(position.x));
        vec2 p = heading*(.41+2.83*z*z*z);
        gl_Position = vec4(p,0.,1.);
        amber = fract(position.y*116.);
        alpha = speed*speed*position.z*smoothstep(.04,.6,u)*(.29+.67*amber);
      }`,
    fragmentShader: /* glsl */ `
      varying float alpha,amber;
      void main() {
        gl_FragColor = vec4(mix(vec3(.27,.57,1.),vec3(1.,.7,.27),step(.68,amber)),alpha);
        ${finish}
      }`,
    depthWrite:false, depthTest:false, transparent:true, blending:AdditiveBlending,
  }));
  const trails=at(parent,new LineSegments(geometry,mat));
  trails.frustumCulled=false;
  trails.renderOrder=10;
  return (ratio:number, motion:number) => {
    speed.value = motion;
    aspect.value = ratio;
    trails.visible = motion>.01;
  };
}
