import {
  ACESFilmicToneMapping, Color, Group, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3,
  WebGLRenderer,
} from "three";
import type { Object3D } from "three";
import type { Anchors, FrameInput, Observatory, ObservatoryActions } from "../app/instrument.ts";
import { carriage, tracks } from "./carriage.ts";
import type { Apparatus, Builder } from "./carriage.ts";
import { clamp, ease, FramePacer } from "./motion.ts";
import { Optics } from "./optics.ts";
import { release } from "./parts.ts";
import type { Handle } from "./parts.ts";
import { proofWheel } from "./wheel.ts";
import { cosmology } from "./cosmology.ts";
import { qcd } from "./qcd.ts";
import { transport } from "./transport.ts";
import { world } from "./world.ts";

const pitch = { pulsar: 0.361, cosmology: 0.314, qcd: 0.317, tables: 0.38 };
const yaw = { pulsar: 0.143, cosmology: -0.105, qcd: 0.115, tables: 0.168 };

const mountRails: Builder = (root, optics, input) => {
  const view = input.view;
  if (view?.chamber === "qcd") return qcd(root, optics, input, view);
  if (view?.chamber === "cosmology") return cosmology(root, optics, input);
  if (view?.chamber === "pulsar" || view?.chamber === "tables") return transport(root, optics, input, view);
  tracks(root, optics);
  return { root, sync() {}, frame: () => false };
};

function needsSwap(a: FrameInput, b: FrameInput): boolean {
  return a.app.chamber !== b.app.chamber || a.view !== b.view;
}

export async function createObservatory(
  host: HTMLElement, anchors: Anchors, initial: FrameInput, actions: ObservatoryActions, build: Builder = mountRails,
): Promise<Observatory> {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!context) throw new Error("WebGL 2 is unavailable.");
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.setClearColor(new Color(0x191a19));

  const scene = new Scene();
  const camera = new PerspectiveCamera(31, 1, 0.15, 100);
  const optics = new Optics(renderer);
  const room = world(scene, optics);
  const rail = new Group();
  scene.add(rail);
  const wheel = proofWheel(rail, optics);

  let current = initial;
  let day = Number(initial.instrument.daylight);
  let space = Number(initial.instrument.space);
  let previous: Apparatus | undefined;
  let device: Apparatus;
  let transition = 1;
  let disposed = false;
  let pending = true;
  let shadow = true;
  let raf = 0;
  let active = false;
  let seconds = 0;
  let width = 0, height = 0;
  let ratio = 1, maxRatio = 1;
  let frameCount = 0;
  let lastCamera = 0;
  const pacer = new FramePacer();
  const pointer = new Vector2();
  const ray = new Raycaster();
  const target = new Vector3();
  const pos = new Vector3();
  const screen = new Vector3();
  const focus = { x: yaw[current.app.chamber], y: pitch[current.app.chamber], zoom: 1 };
  const goal = { ...focus };

  function install(input: FrameInput): Apparatus {
    const root = carriage();
    const next = build(root, optics, input);
    scene.add(next.root);
    next.sync(input);
    return next;
  }

  function retire(a: Apparatus | undefined) {
    if (!a) return;
    a.dispose?.();
    release(a.root);
  }

  function wake() {
    pending = true;
    if (!disposed && active && !raf && !document.hidden) raf = requestAnimationFrame(draw);
  }

  function resize() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    maxRatio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1_900_000 / (width * height)));
    ratio = maxRatio;
    renderer.setDrawingBufferSize(width, height, ratio);
    pacer.reset();
    wake();
  }

  function setCamera() {
    const aspect = width / height;
    const wide = width >= 820;
    const distance = (wide ? 16.31 : 14.45) * Math.max(1, (wide ? 1.57 : 1.27) / aspect) / focus.zoom;
    const bend = Math.sin(transition * Math.PI);
    const angle = focus.x - 0.026 * bend;
    const tilt = focus.y + 0.038 * bend;
    target.set(0, 0.88, 0.18);
    pos.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt));
    camera.position.copy(target).addScaledVector(pos, distance + 0.55 * bend);
    camera.lookAt(target);
    camera.setViewOffset(width, height, 0, height * (wide ? .044 : -.028), width, height);
    camera.updateMatrixWorld();
  }

  function project(obj: Object3D): Vector3 {
    obj.getWorldPosition(screen);
    screen.project(camera);
    screen.x = (screen.x * 0.5 + 0.5) * width;
    screen.y = (0.5 - screen.y * 0.5) * height;
    return screen;
  }

  function pin(el: HTMLElement, obj: Object3D | undefined, visible: boolean) {
    if (!obj || !visible) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    const p = project(obj);
    const w = el === anchors.wheel ? (current.app.tampered ? 153 : 105) : 86;
    const x = clamp(p.x, Math.min(w, width / 2), Math.max(width - w, width / 2));
    const y = clamp(p.y, 32, height - 37);
    const transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    if (el.style.transform !== transform) el.style.transform = transform;
    if (el.hidden) el.hidden = false;
  }

  function draw(now: number) {
    raf = 0;
    if (disposed || document.hidden) return;
    const dt = pacer.take(now);
    if (dt === 0) { raf = requestAnimationFrame(draw); return; }
    const reduced = current.instrument.reduced;
    const moving = transition < 1;
    const approach = reduced ? 1 : 1 - Math.exp(-dt * 13.5);
    const nextDay = Number(current.instrument.daylight);
    const nextSpace = Number(current.instrument.space);
    const lighting = Math.abs(day - nextDay) > 0.001 || Math.abs(space - nextSpace) > .001;
    space = lighting ? space + (nextSpace-space) * (reduced ? 1 : 1 - Math.exp(-dt*7.6)) : nextSpace;
    day = lighting ? day + (nextDay - day) * (reduced ? 1 : 1 - Math.exp(-dt * 7.6)) : nextDay;
    focus.x += (goal.x - focus.x) * approach;
    focus.y += (goal.y - focus.y) * approach;
    focus.zoom += (goal.zoom - focus.zoom) * approach;
    if (moving) {
      transition = reduced ? 1 : clamp(transition + dt / 0.72);
      if (previous) previous.root.position.y = -5.1 * ease(transition / 0.51);
      device.root.position.y = -5.1 * (1 - ease((transition - 0.37) / 0.63));
      if (transition >= 0.51) { retire(previous); previous = undefined; }
    }
    if (!reduced) seconds += dt;
    optics.time.value = seconds;
    if (lighting || pending) {
      room.set(day, current.app.chamber, space);
      renderer.toneMappingExposure = 1.0 - 0.15 * day - .05 * space;
    }
    setCamera();
    const nextCamera = focus.x + 11 * focus.y + 17 * focus.zoom;
    if (pending || moving || lighting || Math.abs(lastCamera - nextCamera) > 0.0002) {
      room.backdrop(renderer, camera);
      lastCamera = nextCamera;
    }
    const wheelMotion = wheel.frame(current, dt);
    const changing = device.frame(dt, seconds);
    if (shadow || moving || lighting || changing || wheelMotion) renderer.shadowMap.needsUpdate = true;
    shadow = pending = false;
    renderer.render(scene, camera);
    pin(anchors.wheel, wheel.anchor, wheel.root.visible);
    pin(anchors.subject, device.subject, transition > 0.87);
    pin(anchors.probe, device.probe, transition > 0.87);
    frameCount++;
    if (frameCount % 30 === 0) {
      const next = clamp(ratio * pacer.quality(), Math.min(maxRatio, 0.76), maxRatio);
      if (Math.abs(next - ratio) > 0.012) {
        ratio = next;
        renderer.setDrawingBufferSize(width, height, ratio);
      }
    }
    if (!reduced) raf = requestAnimationFrame(draw);
  }

  function handleAt(x: number, y: number): { kind: Handle; direction: number } | undefined {
    const rect = canvas.getBoundingClientRect();
    pointer.set((x - rect.left) * 2 / width - 1, 1 - (y - rect.top) * 2 / height);
    ray.setFromCamera(pointer, camera);
    const targets: Object3D[] = [];
    scene.traverseVisible((node) => { if (node.userData.handle) targets.push(node); });
    const hit = ray.intersectObjects(targets, true)[0];
    let object: Object3D | null = hit?.object ?? null;
    while (object && !object.userData.handle) object = object.parent;
    return object ? { kind: object.userData.handle as Handle, direction: Number(object.userData.direction ?? 1) } : undefined;
  }

  let drag: { x: number; y: number; ax: number; ay: number; pointer: number; handle: ReturnType<typeof handleAt> } | undefined;
  function down(event: PointerEvent) {
    if (event.button !== 0 || drag) return;
    const { clientX: x, clientY: y } = event;
    drag = { x, y, ax: goal.x, ay: goal.y, pointer: event.pointerId, handle: handleAt(x, y) };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (drag.handle?.kind === "probe" && device.rail) {
      const [a, b] = device.rail;
      const x0 = project(a).x;
      const x1 = project(b).x;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      if (Math.abs(x1 - x0) > 1) actions.inspect(clamp((x - x0) / (x1 - x0)));
    } else {
      goal.x = clamp(drag.ax - (event.clientX - drag.x) * 0.0045, -0.81, 0.81);
      goal.y = clamp(drag.ay + (event.clientY - drag.y) * 0.0032, 0.16, 0.89);
    }
    wake();
  }

  function up(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const d = drag;
    drag = undefined;
    canvas.style.cursor = "";
    if (event.type !== "pointerup" || !d.handle || Math.hypot(event.clientX - d.x, event.clientY - d.y) > 6) return;
    const { kind, direction } = d.handle;
    if (kind === "proof") actions.proof();
    else if (kind === "step") actions.step(direction);
    else if (kind !== "probe") actions.select(kind);
  }

  function zoom(amount: number) {
    goal.zoom = clamp(goal.zoom * Math.exp(amount), 0.78, 1.42);
    wake();
  }

  function reset() {
    goal.x = yaw[current.app.chamber];
    goal.y = pitch[current.app.chamber];
    goal.zoom = 1;
    wake();
  }

  function scroll(event: WheelEvent) {
    if (event.ctrlKey || width < 820 || !event.shiftKey) return;
    event.preventDefault();
    zoom(-clamp(event.deltaY, -140, 140) * 0.0012);
  }

  function lose(event: Event) {
    event.preventDefault();
    actions.lost("The graphics context closed. Flat view preserves your check.");
  }

  function visibility() {
    pacer.reset();
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else wake();
  }

  const observer = new ResizeObserver(resize);
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", lose);
    document.removeEventListener("visibilitychange", visibility);
    retire(device);
    retire(previous);
    release(scene);
    room.dispose();
    optics.dispose();
    renderer.dispose();
    if (!context?.isContextLost()) renderer.forceContextLoss();
    canvas.remove();
    for (const a of Object.values(anchors)) a.hidden = true;
  }

  try {
    device = install(initial);
    room.set(day, current.app.chamber, space);
    resize();
    setCamera();
    wheel.frame(initial, 1);
    device.frame(1, 0);
    await renderer.compileAsync(scene, camera);
    if (context.isContextLost()) throw new Error("WebGL context lost.");
    host.prepend(canvas);
    observer.observe(host);
    canvas.addEventListener("webglcontextlost", lose);
    document.addEventListener("visibilitychange", visibility);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    canvas.addEventListener("wheel", scroll, { passive: false });
    canvas.addEventListener("dblclick", reset);
    active = true;
    wake();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    update(input) {
      const swap = needsSwap(input, current);
      const change = input.app.chamber !== current.app.chamber;
      current = input;
      if (swap) {
        retire(previous);
        previous = device;
        device = install(input);
        transition = 0;
        if (change) reset();
      } else device.sync(input);
      shadow = true;
      wake();
    },
    zoom, reset, dispose,
  };
}
