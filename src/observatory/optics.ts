import {
  AdditiveBlending, Color, DataTexture, DataUtils, DoubleSide, EquirectangularReflectionMapping,
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PMREMGenerator, RGBAFormat, RepeatWrapping, ShaderMaterial, Vector2,
} from "three";
import type { Material, Texture, WebGLRenderer } from "three";

export const finish = /* glsl */ "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
export const surface = /* glsl */ [
  "varying vec3 vWorld; varying vec3 vN; varying vec2 vUv;",
  "void main(){",
  "vec4 p = modelMatrix * vec4(position,1.0);",
  "vWorld = p.xyz; vN = normalize((vec4(normalMatrix * normal,0.) * viewMatrix).xyz);",
  "vUv = uv; gl_Position = projectionMatrix * viewMatrix * p;",
  "}",
].join("\n");

export function randomSequence(seed: number): () => number {
  let x = seed;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/** Capture a virtual studio. Narrow strips light the turned edges. The
 * broad warm window and cool fill remain visible in polished reflections. */
function studio(renderer: WebGLRenderer) {
  const width = 512;
  const height = width / 2;
  const data = new Uint16Array(width * height * 4);
  const half = DataUtils.toHalfFloat;
  for (let j = 0; j < height; j++) {
    const y = (j + 0.5) / height;
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) / width;
      const stripe = (center: number, span: number) => Math.max(0, Math.min(1, (span - Math.abs(x - center)) * 520));
      const warm = y > 0.5 && y < 0.83 ? 8 * stripe(0.392, 0.065) + 14 * stripe(0.155, 0.017)
        + 3.5 * stripe(0.945, 0.044) + 9 * stripe(0.678, 0.012) : 0;
      const cool = y > 0.42 && y < 0.78 ? 4 * stripe(0.802, 0.052) + 2 * stripe(0.586, 0.04) : 0;
      const strip = (y > 0.44 && y < 0.456 ? 3 : 0) + (y > 0.86 && y < 0.895 ? 2.5 : 0);
      const fill = 0.018 + 0.17 * y * y + strip;
      const offset = 4 * (j * width + i);
      data[offset] = half(fill + warm + cool * 0.75);
      data[offset + 1] = half(fill * 0.92 + warm * 0.8 + cool * 0.9);
      data[offset + 2] = half(fill * 0.84 + warm * 0.53 + cool);
      data[offset + 3] = half(1);
    }
  }
  const env = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  env.mapping = EquirectangularReflectionMapping;
  env.magFilter = env.minFilter = LinearFilter;
  env.needsUpdate = true;
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(env);
  pmrem.dispose();
  env.dispose();
  return target;
}

function texture(pixels: Uint8Array, size: number): DataTexture {
  const t = new DataTexture(pixels, size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Correlated lathe marks with small independent pits in the alloy. */
function machining() {
  const random = randomSequence(7040);
  const size = 256;
  const normals = new Uint8Array(size * size * 4);
  const finish = new Uint8Array(normals.length);
  for (let j = 0; j < size; j++) {
    const groove = (random() - 0.5) * 50;
    for (let i = 0; i < size; i++) {
      const n = 4 * (j * size + i);
      const grain = random() * 2 - 1;
      const pit = random() > 0.995 ? 50 : 0;
      normals[n] = 128 + 5 * grain;
      normals[n + 1] = 128 + groove + 14 * grain + pit;
      normals[n + 2] = 252;
      normals[n + 3] = 255;
      finish[n] = 128 + 119 * grain;
      finish[n + 1] = 181 + groove + 28 * grain + pit * 0.4;
      finish[n + 2] = random() * 255;
      finish[n + 3] = 255;
    }
  }
  return { normal: texture(normals, size), finish: texture(finish, size) };
}

export class Optics {
  readonly day = { value: 0 };
  readonly time = { value: 0 };
  readonly maps = machining();
  readonly studio: ReturnType<typeof studio>;
  readonly #materials = new Set<Material>();

  readonly brass = this.#metal(0xbb8547, 0.438, 0.45);
  readonly bright = this.#metal(0xe5b065, 0.414, 0.31);
  readonly bronze = this.#metal(0x84502c, 0.52, 0.32);
  readonly steel = this.#metal(0xa3a9a7, 0.44, 0.39);
  readonly gunmetal = this.#metal(0x424441, 0.5, 0.25);
  readonly lacquer = this.keep(new MeshStandardMaterial({ color: 0x141817, metalness: 0.44, roughness: 0.28 }));
  readonly shadow = this.keep(new MeshStandardMaterial({ color: 0x090b0b, metalness: 0.1, roughness: 0.8 }));
  readonly ink = this.keep(new MeshBasicMaterial({ color: 0x181512, toneMapped: false }));
  readonly inlay = this.keep(new MeshBasicMaterial({ color: 0xe0b675, toneMapped: false }));
  readonly light = this.keep(new MeshBasicMaterial({ color: new Color(4.6, 2.0, 0.42) }));
  readonly red = this.keep(new MeshBasicMaterial({ color: 0xff6046, toneMapped: false }));
  readonly stone = this.#stone();
  readonly glass = this.crown(0x8ec5cf, 0.24);
  readonly amber = this.crown(0xf8b64e, 0.48);
  readonly lens = this.crown(0x9ed3df, 0.085);

  constructor(renderer: WebGLRenderer) {
    this.studio = studio(renderer);
  }

  keep<T extends Material>(mat: T): T {
    this.#materials.add(mat);
    return mat;
  }

  #metal(color: number, roughness: number, anisotropy: number) {
    return this.keep(new MeshPhysicalMaterial({
      color, metalness: 0.92, roughness, anisotropy, normalMap: this.maps.normal,
      normalScale: new Vector2(0.085, 0.132), roughnessMap: this.maps.finish,
    }));
  }

  #stone() {
    const mat = this.keep(new MeshStandardMaterial({ color: 0xffffff, metalness: 0.12, roughness: 0.71, envMapIntensity: 0.24 }));
    mat.onBeforeCompile = (s) => {
      s.uniforms.uDay = this.day;
      s.uniforms.uClock = this.time;
      s.uniforms.uStone = { value: this.maps.finish };
      s.vertexShader = "varying vec3 vBench;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vBench=position;");
      s.fragmentShader = "uniform float uDay,uClock; uniform sampler2D uStone; varying vec3 vBench;\n" + s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "vec2 p = vBench.xz;",
        "vec3 dust = texture2D(uStone,p*0.46).rgb;",
        "float veins = texture2D(uStone,p*vec2(0.011,0.046) + vec2(0.,0.002*sin(5.*p.x+1.7*p.y))).b;",
        "float fines = texture2D(uStone,p*vec2(1.43,1.65)).b;",
        "vec3 rock = mix(vec3(0.009,0.014,0.017),vec3(0.39,0.34,0.258),uDay);",
        "diffuseColor.rgb = rock*(0.36+0.56*dust.r+0.47*fines+0.34*veins);",
        "diffuseColor.rgb *= 1. - 0.19*smoothstep(4.,6.,length(p));",
      ].join("\n"));
      s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor += (dust.b-0.5)*0.24;");
      s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", [
        "float sun = smoothstep(-1.4,1.2,p.x-p.y*0.96+uDay*8.-1.45);",
        "float shade = smoothstep(0.06,0.13,abs(fract((p.x-0.96*p.y)*0.44+uDay*2.4)-0.34));",
        "float mask = smoothstep(0.2,0.83,p.y)*(1.-smoothstep(1.05,3.45,p.y))*(1.-smoothstep(2.8,4.2,abs(p.x)));",
        "float fold = p.x*2.8 + p.y*1.75 + 0.74*sin(p.x*2.1 - p.y*0.6 + uClock*.69);",
        "float line = length((p-vec2(1.76,1.61))*vec2(1.0,1.56))-1.08+sin(fold)*.064 + .074*sin(uClock*.72);",
        "float caustic = (0.008/(0.012+abs(line)) + .004/(.011+abs(line+.094)))*smoothstep(.3,.85,sin(fold*2.1));",
        "outgoingLight *= mix(0.57,1.05+0.48*shade,sun);",
        "vec2 rail = max(abs(p) - vec2(3.53,.98), 0.);",
        "vec2 wheel = max(abs(p-vec2(2.72,2.65)) - vec2(.86,.47), 0.);",
        "float ao = min(length(rail),length(wheel));",
        "outgoingLight *= .23+.77*smoothstep(0.,.44,ao);",
        "float fringe = exp(-pow((p.y-1.08)*2.1,2.))*exp(-abs(p.x)*1.44);",
        "outgoingLight += vec3(1.,.46,.14)*fringe*(.06+.12*pow(abs(sin(p.x*49.+p.y*2.7)),6.));",
        "outgoingLight += vec3(1.,0.65,0.29)*mask*caustic*(0.36+0.52*uDay);",
        "#include <opaque_fragment>",
      ].join("\n"));
    };
    return mat;
  }

  crown(tint: number, opacity: number) {
    return this.keep(new ShaderMaterial({
      uniforms: { uTint: { value: new Color(tint) }, uOpacity: { value: opacity }, uClock: this.time, uDay: this.day },
      vertexShader: surface,
      fragmentShader: [
        "uniform vec3 uTint; uniform float uOpacity,uDay,uClock; varying vec3 vWorld,vN;",
        "void main(){",
        "vec3 n=normalize(vN); vec3 v=normalize(cameraPosition-vWorld);",
        "vec3 r=reflect(-v,n); r.x+=.055*sin(uClock*.87+vWorld.y*3.);",
        "float f=0.042+0.958*pow(1.-abs(dot(v,n)),5.);",
        "float strip=pow(max(0.,1.-abs(r.x-0.38)),18.)+pow(max(0.,1.-abs(r.x+0.72)),28.);",
        "float sun=pow(max(0.,dot(r,normalize(vec3(0.57,0.69,-0.54)))),35.);",
        "vec3 spectral=mix(vec3(0.43,0.78,1.),vec3(1.,0.78,0.43),smoothstep(-0.5,0.5,r.x));",
        "vec3 c=uTint*(0.35+0.22*uDay)+f*spectral*1.4 + (strip*0.96+sun*2.4)*vec3(1.,0.9,0.69);",
        "gl_FragColor=vec4(c,clamp(uOpacity+f*0.62+strip*0.38+sun,0.,0.96));",
        finish, "}",
      ].join("\n"),
      transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    }));
  }

  glow(color: number, strength: number, additive = true) {
    return this.keep(new ShaderMaterial({
      uniforms: { uColor: { value: new Color(color) }, uStrength: { value: strength } },
      vertexShader: surface,
      fragmentShader: [
        "uniform vec3 uColor; uniform float uStrength; varying vec2 vUv;",
        "void main(){ vec2 p=(vUv-.5)*2.;float d=dot(p,p);",
        "gl_FragColor=vec4(uColor, max(0.,1.-d)*max(0.,1.-d)*uStrength);",finish,"}",
      ].join("\n"),
      ...(additive ? { blending: AdditiveBlending } : {}),
      transparent: true, depthWrite: false,
    }));
  }

  dispose(): void {
    for (const mat of this.#materials) mat.dispose();
    for (const t of Object.values<Texture>(this.maps)) t.dispose();
    this.studio.dispose();
  }
}
