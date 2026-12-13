import {
  ACESFilmicToneMapping, Color, Group, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3,
  WebGLRenderer,
} from "three";
import type { Object3D } from "three";
import type { Anchors, FrameInput, Observatory, ObservatoryActions } from "../app/instrument.ts";
import type { AppStore, ChamberView } from "../app/state.ts";
import { balance } from "./balance.ts";
import { skyAtlas } from "./atlas.ts";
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
  if (input.journey?.board && view?.chamber === "tables") return balance(root, optics, input, input.journey.board);
  if (view?.chamber === "qcd") return qcd(root, optics, input, view);
  if (view?.chamber === "cosmology") return cosmology(root, optics, input);
  if (view?.chamber === "pulsar" || view?.chamber === "tables") return transport(root, optics, input, view);
  tracks(root, optics);
  return { root, sync() {}, frame: () => false };
};

function needsSwap(a: FrameInput, b: FrameInput): boolean {
  if (a.journey?.board || b.journey?.board) {
    return a.journey?.step !== b.journey?.step || !!a.journey?.board !== !!b.journey?.board;
  }
  return a.app.chamber !== b.app.chamber || a.view !== b.view;
}

export async function createObservatory(
  canvas: HTMLCanvasElement, context: WebGL2RenderingContext,
  host: HTMLElement, anchors: Anchors, initial: FrameInput, actions: ObservatoryActions, readView: AppStore["view"],
): Promise<Observatory> {
  canvas.setAttribute("aria-hidden", "true");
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
  const atlas = skyAtlas();

  let current = initial;
  let day = Number(initial.instrument.daylight);
  let space = Number(initial.instrument.space);
  let previous: Apparatus | undefined;
  let device: Apparatus;
  let transition = 1;
  let overture = initial.prologue ? 1 : 0;
  let arrival = 1;
  let inspection = Number(current.instrument.inspecting);
  const drift = new Vector2();
  const hover = new Vector2();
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

  // Reuse only the instruments for pinned records. Local tables and practice
  // boards own their geometry until the next change of instrument.
  const prepared = new Map<ChamberView, Apparatus>();
  function install(input: FrameInput): Apparatus {
    const view = input.view;
    const next = (view && prepared.get(view)) ?? mountRails(carriage(), optics, input);
    if (view && (view.chamber !== "tables" || input.app.userTables.status === "example")) {
      prepared.set(view, next);
    }
    scene.add(next.root);
    next.sync(input);
    return next;
  }

  function retire(a: Apparatus | undefined) {
    if (!a) return;
    if (!disposed && [...prepared.values()].includes(a)) {
      a.root.removeFromParent();
      return;
    }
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
    const { reduced } = current.instrument;
    const t = reduced ? 0 : seconds;
    const intro = ease(overture);
    const arc = Math.sin(transition * Math.PI);
    const swoop = Math.sin(intro * Math.PI);
    const landing = 1 - ease(arrival);
    const span = (wide ? 11.6 : 8.84) + intro * (wide ? .95 : .45);
    const distance = Math.max(wide ? 13.36 : 13, span / (aspect * .554)) / focus.zoom;
    const idle = reduced || drag ? 0 : (1 - intro) * (1 - inspection);
    const angle = focus.x * (1 - intro) + intro * (-.32 + .37 * Math.sin(.18 * t))
      + (.056 * drift.x + .047 * Math.sin(.31 * t)) * idle - .49 * arc - .42 * landing + .16 * swoop;
    const tilt = focus.y * (1 - intro) + intro * (.316 + .083 * Math.sin(.22 * t))
      + (.026 * drift.y + .016 * Math.cos(.33 * t)) * idle + .155 * arc + .2 * landing - .12 * swoop;
    target.set(0, 1.18, 0.18);
    pos.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt));
    camera.position.copy(target).addScaledVector(pos, distance * (1 + .25 * arc + .34 * landing - .131 * swoop));
    camera.lookAt(target);
    const shift = wide ? -.051 * inspection * (1 - intro) : 0;
    room.animate(aspect, reduced ? 0 : Math.max(arc, swoop, landing));
    const lift = wide ? .021 - .055 * intro : -.026 - .074 * inspection * (1 - intro);
    camera.setViewOffset(width, height, width * shift, height * lift, width, height);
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
    if (current.journey?.atlas) {
      renderer.toneMappingExposure = 1;
      atlas.render(renderer, width, height, ratio, current.journey, dt, reduced);
      if (!reduced) raf = requestAnimationFrame(draw);
      return;
    }
    const moving = transition < 1;
    const presenting = current.prologue ? 1 : 0;
    overture += clamp(presenting - overture, -dt / 1.48, dt / .92);
    arrival = reduced ? 1 : clamp(arrival + dt / 1.18);
    if (reduced) overture = presenting;
    drift.lerp(hover, reduced ? 1 : 1 - Math.exp(-dt * 3.3));
    const approach = reduced ? 1 : 1 - Math.exp(-dt * 13.5);
    inspection += (Number(current.instrument.inspecting) - inspection) * approach;
    const nextDay = Number(current.instrument.daylight);
    const nextSpace = Number(current.instrument.space);
    const lighting = Math.abs(day - nextDay) > 0.001 || Math.abs(space - nextSpace) > .001;
    space = lighting ? space + (nextSpace-space) * (reduced ? 1 : 1 - Math.exp(-dt*7.6)) : nextSpace;
    day = lighting ? day + (nextDay - day) * (reduced ? 1 : 1 - Math.exp(-dt * 7.6)) : nextDay;
    focus.x += (goal.x - focus.x) * approach;
    focus.y += (goal.y - focus.y) * approach;
    focus.zoom += (goal.zoom - focus.zoom) * approach;
    if (moving) {
      transition = reduced ? 1 : clamp(transition + dt / 1.1);
      if (previous) previous.root.position.y = -5.1 * ease(transition / 0.51);
      const rise = ease((transition - .26) / .74);
      device.root.position.y = -4.4 * (1 - rise);
      device.root.rotation.y = -.41 * (1 - rise);
      if (transition >= 0.51) { retire(previous); previous = undefined; }
    }
    if (!reduced) seconds += dt;
    optics.time.value = seconds;
    optics.light.color.setRGB(4.2, 1.9, .39).multiplyScalar(1 + .21 * Math.sin(seconds * 2.68));
    if (lighting || pending) {
      room.set(day, current.app.chamber, space, current.journey?.progress ?? 0);
      renderer.toneMappingExposure = 1.0 - 0.15 * day - .05 * space;
    }
    setCamera();
    const nextCamera = camera.position.x + 7 * camera.position.y + 13 * camera.position.z + overture;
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
    if (!reduced && frameCount % 30 === 0) {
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

  function railPosition(event: PointerEvent) {
    if (!device.rail) return 0;
    const [a, b] = device.rail;
    const x0 = project(a).x;
    const x1 = project(b).x;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    return Math.abs(x1 - x0) > 1 ? clamp((x - x0) / (x1 - x0)) : 0;
  }

  function move(event: PointerEvent) {
    if (!drag && event.pointerType === "mouse") {
      const rect = canvas.getBoundingClientRect();
      hover.set(2 * (event.clientX - rect.left) / width - 1, 1 - 2 * (event.clientY - rect.top) / height);
    }
    if (!drag || event.pointerId !== drag.pointer) return;
    if (drag.handle?.kind === "probe" && device.rail) {
      actions.inspect(railPosition(event));
    } else if (drag.handle?.kind === "token") {
      if (Math.abs(event.clientX - drag.x)>5) device.drag?.(drag.handle.direction, railPosition(event));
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
    if (d.handle?.kind === "token" && current.journey?.board) {
      const from = d.handle.direction;
      device.drag?.(from, undefined);
      if (event.type === "pointerup") {
        const to = Math.round(railPosition(event) * (current.journey.board.gold.length - 1));
        if (Math.abs(event.clientX - d.x) <= 6) actions.token(from);
        else if (from !== to) actions.token(from, to);
      }
      wake();
      return;
    }
    if (event.type !== "pointerup" || !d.handle || Math.hypot(event.clientX - d.x, event.clientY - d.y) > 6) return;
    const { kind, direction } = d.handle;
    if (kind === "proof") actions.proof();
    else if (kind === "step") actions.step(direction);
    else if (kind !== "probe" && kind !== "token") actions.select(kind);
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
    for (const instrument of new Set([device, previous, ...prepared.values()])) retire(instrument);
    prepared.clear();
    release(scene);
    atlas.dispose();
    room.dispose();
    optics.dispose();
    renderer.dispose();
    if (!context?.isContextLost()) renderer.forceContextLoss();
    canvas.remove();
    for (const a of Object.values(anchors)) a.hidden = true;
  }

  try {
    device = install(initial);
    room.set(day, current.app.chamber, space, current.journey?.progress ?? 0);
    resize();
    setCamera();
    wheel.frame(initial, 1);
    device.frame(1, 0);
    // Evidence can arrive during shader compilation. Prepare each available
    // instrument once without waiting for a worker result or a network request.
    function prepareInstruments() {
      for (const chamber of ["pulsar", "cosmology", "qcd", "tables"] as const) {
        if (chamber === initial.app.chamber && initial.view) continue;
        if (chamber === "tables" && initial.app.userTables.status !== "example") continue;
        const view = readView(chamber);
        if (!view || prepared.has(view)) continue;
        const app = { ...initial.app, chamber, verdicts: {} };
        const input = { ...initial, app, view };
        const spare = install(input);
        if (chamber === initial.app.chamber) {
          retire(device);
          device = spare;
          current = input;
          device.frame(1,0);
        }
      }
    }
    prepareInstruments();
    await Promise.all([renderer.compileAsync(scene, camera), atlas.compile(renderer)]);
    if (!initial.view) prepareInstruments();
    atlas.prepare(renderer, width, height, ratio);
    room.backdrop(renderer, camera);
    renderer.render(scene, camera);
    for (const spare of prepared.values()) {
      if (spare !== device) spare.root.removeFromParent();
    }
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (context.isContextLost()) throw new Error("WebGL context lost.");
    host.prepend(canvas);
    observer.observe(host);
    canvas.addEventListener("webglcontextlost", lose);
    document.addEventListener("visibilitychange", visibility);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", () => hover.set(0, 0));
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
      if (input.journey?.atlas && !current.journey?.atlas) atlas.reset();
      if (current.journey?.atlas && !input.journey?.atlas && current.journey.landing >= 0) arrival = 0;
      const swap = needsSwap(input, current);
      const change = input.app.chamber !== current.app.chamber;
      current = input;
      if (swap) {
        drag = undefined;
        retire(previous);
        previous = device;
        device = install(input);
        transition = 0;
        device.enter?.();
        if (change) reset();
      } else device.sync(input);
      shadow = true;
      wake();
    },
    zoom, reset, dispose,
  };
}
