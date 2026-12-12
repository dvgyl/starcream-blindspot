import {
  LinearFilter, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from "three";
import type { Camera, WebGLRenderer } from "three";
import { part, release } from "./parts.ts";

// Cache the distant sky at display resolution. Stars, dust and clouds stay
// fixed in the same field while the camera moves in front of it.
const sky = /* glsl */ `
  uniform vec2 size;
  uniform bool deep;
  varying vec2 coord;

  float hash(vec2 p) {
    vec3 a = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    a += dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float dust(vec2 p) {
    float f=0., weight=.51;
    for(int i=0;i<7;i++) {
      f+=weight*noise(p);
      p=mat2(1.71,1.21,-1.21,1.71)*p+vec2(18.4,54.3);
      weight*=.51;
    }
    return f;
  }
  vec3 starLayer(vec2 p,float frequency,float rate,float radius) {
    vec2 q = p*frequency;
    vec2 cell = floor(q);
    float chance = hash(cell + 72.4);
    if(chance>rate) return vec3(0);
    float b = hash(cell-8.12);
    float temp = hash(cell+5.2);
    float sizeJitter = mix(.43,1.23,pow(b,3.));
    vec2 off = .13 + .74*vec2(hash(cell),hash(cell+39.2));
    vec2 d = (fract(q)-off) * (size.y/frequency);
    float distancePx=length(d);
    float r=radius*sizeJitter;
    float core=exp(-dot(d,d)/max(.31,r*r*.53));
    float glow=exp(-distancePx/(r*2.67));
    float spike=exp(-abs(d.x*d.y)*3.6)*exp(-distancePx/(r*3.9));
    vec3 color=mix(vec3(.34,.59,1.),vec3(1.,.89,.69),temp);
    return color*(core+glow*.036+spike*.18*step(1.8,r))*(.016+.81*pow(b,4.));
  }
  void main(){
    vec2 scale = vec2(size.x/size.y,1.);
    vec2 p = (coord - .5)*scale;
    vec2 q = p * mat2(.91,-.415,.415,.91);
    float clouds = dust(q*4.27+107.16);
    float detail = dust(q*18.3-61.2+1.3*clouds);
    float fine = dust(q*72.+clouds*3.);
    float density = exp(-abs(q.y-.285+.187*(clouds-.55)+.14*sin(q.x*3.1))*8.63);
    float nebula = density*smoothstep(.39,.76,clouds*.53 + detail*.39 + fine*.25);
    vec3 skyColor = vec3(.0012,.0022,.0059);
    skyColor += vec3(.003,.006,.014)*clouds;
    skyColor += mix(vec3(.008,.032,.069),vec3(.073,.044,.052),smoothstep(.29,.82,detail))*nebula;
    skyColor *= .87+.21*detail;
    skyColor += .43*starLayer(p,159.,.065+.26*nebula,.72);
    skyColor += .98*starLayer(p+142.5,61.4,.14,1.04);
    skyColor += 1.36*starLayer(p-127.8,23.73,.11,1.68);
    skyColor += 1.74*starLayer(p+88.2,8.43,.19,2.04);

    if (deep) {
      vec2 st = p * mat2(.81,.585,-.585,.81);
      float gas = dust(st*vec2(4.73,9.35)+detail*.9+68.);
      float silk = dust(st*vec2(19.,61.)+vec2(gas*7.,detail*2.)-19.);
      float plume = exp(-abs(st.y+.114+.28*(gas-.45)-.19*sin(st.x*4.5))*5.9);
      float veil = smoothstep(.38,.81,gas*.5+silk*.42+fine*.27);
      skyColor += vec3(.009,.017,.046)*plume;
      skyColor += mix(vec3(.012,.048,.129),vec3(.19,.086,.081),smoothstep(.33,.78,detail)) * plume*veil;
      skyColor *= .48+.67*smoothstep(.21,.69,clouds*.53+gas*.46);
      skyColor += .81*starLayer(p-17.,144.,.17+.35*plume,.91);
      gl_FragColor = vec4(sqrt(max(vec3(0.),skyColor))*.68,1.);
      return;
    }

    // A sphere extends below the image. The chord length gives the
    // optical depth of the atmosphere along a ray through the limb.
    float radius = 2.41;
    vec2 planet = p - vec2(.216*scale.x, -radius+.077);
    float r = length(planet);
    float h = r-radius;
    float angle = atan(planet.x,planet.y);
    float solarAngle = .133*scale.x/radius;
    float azimuth = angle - solarAngle;
    float intensity = exp(-abs(azimuth)*4.1);
    if (h<0.) {
      float chord = sqrt(max(0.,radius*radius-r*r));
      vec3 normal = vec3(planet.x, planet.y, chord)/radius;
      vec2 surface = vec2(angle*radius,chord);
      vec2 curl = vec2(dust(surface*6.+6.), dust(surface*7.-114.));
      float continents = dust(surface*4.5+curl*.42);
      float vapor = dust(surface*vec2(17.,24.)+curl*2.23);
      float streaks = dust(surface*vec2(58.,105.)+vapor*2.5+curl*3.7);
      float cover = smoothstep(.447,.69,vapor*.69+streaks*.47-.045);
      vec3 sea = vec3(.003,.016,.042);
      vec3 land = vec3(.037,.054,.066);
      vec3 cloud = vec3(.21,.34,.47)*(.23+streaks*.94);
      vec3 terrain = mix(mix(sea,land,smoothstep(.514,.546,continents)),cloud,cover);
      float sun = smoothstep(.41,.97, dot(normal,normalize(vec3(.57,1.,-.55))));
      skyColor = terrain*(.035+.87*sun)*(.27+.73*intensity);
      skyColor += vec3(.017,.049,.138)*exp(h*5.69)*intensity*(.68+cover*.44);
      skyColor *= smoothstep(-.65,.0,h);
    }
    float glow = exp(-abs(h)*20.);
    vec3 rayleigh = vec3(.054,.25,1.)*exp(-abs(h)*108.)
                  + vec3(.021,.104,.39)*glow + vec3(.25,.64,1.)*exp(-abs(h)*530.);
    vec3 twilight = vec3(.83,.248,.074)*exp(-abs(azimuth)*10.3)*(glow*.31+.63*exp(-abs(h)*211.));
    skyColor += (rayleigh*(.17+.71*intensity)+twilight) * (.23+.77*smoothstep(-.6,.26,p.x));

    vec2 sun = (planet-vec2(sin(solarAngle),cos(solarAngle))*(radius+.005));
    float d = length(sun);
    vec3 source = vec3(1.,.73,.39)*(.061*exp(-d*6.)+.67*exp(-d*37.));
    source += vec3(1.,.49,.137)*exp(-d*16.)*.39;
    source += vec3(1.,.85,.59)*exp(-abs(sun.y)*637.)*exp(-abs(sun.x)*9.)*.26;
    source += vec3(2.37,1.78,1.24)*exp(-d*137.);
    skyColor += source * smoothstep(-.017,.002,h);
    float grain = (hash(gl_FragCoord.xy+19.)-.5)/255.;
    gl_FragColor = vec4(sqrt(max(vec3(0.),skyColor))*.68 + grain,1.);
  }`;

export function orbitSky(deep = false) {
  const view = new Scene();
  const target = new WebGLRenderTarget(1,1,{ minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const size = { value: new Vector2() };
  const material = new ShaderMaterial({
    uniforms: { size, deep: { value: deep } },
    vertexShader: "varying vec2 coord; void main(){coord=uv; gl_Position=vec4(position.xy,1.,1.);}",
    fragmentShader: sky, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const mesh = part(view,new PlaneGeometry(2,2),material);
  mesh.frustumCulled = false;
  return {
    sky: target.texture,
    capture(renderer: WebGLRenderer,camera: Camera, aspect: number, displayHeight = renderer.domElement.clientHeight) {
      const height = Math.min(1600,Math.round(Math.sqrt(2_900_000 / aspect)),Math.max(960,Math.floor(displayHeight*1.15)));
      const width = Math.round(height*aspect);
      if (size.value.x===width && size.value.y===height) return;
      size.value.set(width,height);
      target.setSize(width,height);
      renderer.setRenderTarget(target);
      renderer.render(view,camera);
      renderer.setRenderTarget(null);
    },
    dispose() { target.dispose(); material.dispose(); release(view); },
  };
}
