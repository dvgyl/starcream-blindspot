import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Mesh,
  Object3D, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from "three";
import type { Material } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2;
export const HALF = Math.PI / 2;
export type Point = [number, number, number];
export type Handle = "token" | "proof" | "probe" | "step" | "pulsar" | "tables" | "cosmology" | "qcd";

export function at<T extends Object3D>(parent: Object3D, object: T, x = 0, y = 0, z = 0): T {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

export function group(parent: Object3D, x = 0, y = 0, z = 0): Group {
  return at(parent, new Group(), x, y, z);
}

export function part(parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0): Mesh {
  const item = at(parent, new Mesh(geo, mat), x, y, z);
  item.receiveShadow = !mat.transparent;
  return item;
}

export function block(parent: Object3D, mat: Material, size: Point, pos: Point, bevel = 0): Mesh {
  const geo = bevel > 0 ? new RoundedBoxGeometry(...size, 1, bevel) : new BoxGeometry(...size);
  return part(parent, geo, mat, ...pos);
}

export function cylinder(parent: Object3D, mat: Material, radius: number, height: number, pos: Point, sides = 48): Mesh {
  return part(parent, new CylinderGeometry(radius, radius, height, sides), mat, ...pos);
}

export function ball(parent: Object3D, mat: Material, radius: number, pos: Point, sides = 32): Mesh {
  return part(parent, new SphereGeometry(radius, sides, Math.max(8, sides >> 1)), mat, ...pos);
}

export function rod(parent: Object3D, mat: Material, radius: number, a: Point, b: Point, sides = 12): Mesh {
  const dir = new Vector3(...b).sub(new Vector3(...a));
  const middle = new Vector3(...a).addScaledVector(dir, 0.5);
  const mesh = cylinder(parent, mat, radius, dir.length(), middle.toArray(), sides);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/** Turn a radial profile around the vertical spindle. */
export function turn(parent: Object3D, mat: Material, profile: [number, number][], sides = 128, arc = TAU): Mesh {
  const points = profile.map(([r, h]) => new Vector2(r, h));
  return part(parent, new LatheGeometry(points, sides, 0, arc), mat);
}

export function ring(parent: Object3D, mat: Material, radius: number, width: number, y: number, depth = 0.035, sides = 144, arc = TAU): Mesh {
  const a = radius - width / 2;
  const b = radius + width / 2;
  const l = y - depth / 2;
  const h = y + depth / 2;
  const e = Math.min(depth * 0.23, width * 0.22, 0.025);
  return turn(parent, mat, [
    [b - e, l], [b, l + e], [b, h - e], [b - e, h], [a + e, h],
    [a, h - e], [a, l + e], [a + e, l], [b - e, l],
  ], sides, arc);
}

export function fillet(parent: Object3D, mat: Material, radius: number, wire: number, height: number, sides = 112, arc = TAU): Mesh {
  const item = part(parent, new TorusGeometry(radius, wire, 8, sides, arc), mat, 0, height, 0);
  item.rotation.x = -HALF;
  return item;
}

export function instances(parent: Object3D, geo: BufferGeometry, mat: Material, count: number, place: (object: Object3D, i: number) => void): InstancedMesh {
  const mesh = new InstancedMesh(geo, mat, count);
  const item = new Object3D();
  for (let i = 0; i < count; i++) {
    item.rotation.set(0, 0, 0);
    item.position.set(0, 0, 0);
    item.scale.set(1, 1, 1);
    place(item, i);
    item.updateMatrix();
    mesh.setMatrixAt(i, item.matrix);
  }
  parent.add(mesh);
  return mesh;
}

export function graduations(parent: Object3D, mat: Material, r: number, y: number, count: number, length: number, thick = 0.009, arc = TAU, start = 0): InstancedMesh {
  return instances(parent, new BoxGeometry(), mat, count, (o, i) => {
    const a = start + i * arc / count;
    const d = length * (i % 10 === 0 ? 1 : i % 5 === 0 ? 0.69 : 0.37);
    o.position.set((r - d / 2) * Math.sin(a), y, (r - d / 2) * Math.cos(a));
    o.scale.set(thick * (i % 10 === 0 ? 1.8 : 1), 0.007, d);
    o.rotation.y = a;
  });
}

export function knurl(parent: Object3D, mat: Material, radius: number, width: number, y: number, count = 96): InstancedMesh {
  return instances(parent, new BoxGeometry(), mat, count, (o, i) => {
    const a = i * TAU / count;
    o.position.set(radius * Math.sin(a), y, radius * Math.cos(a));
    o.scale.set(radius * 3.7 / count, width, radius * 2.5 / count);
    o.rotation.y = a + 0.32;
  });
}

/** Merge stationary parts in the local frame. Moving parts stay separate. */
export function machine(parent: Group, shadow = true): void {
  const batches = new Map<Material, BufferGeometry[]>();
  for (const m of parent.children.slice()) {
    if (!(m instanceof Mesh) || m instanceof InstancedMesh || m.userData.handle || Array.isArray(m.material)) continue;
    const material = m.material as Material;
    if (material.transparent) continue;
    m.updateMatrix();
    const original = m.geometry as BufferGeometry;
    const geo = original.index ? original.toNonIndexed() : original;
    geo.applyMatrix4(m.matrix);
    const list = batches.get(material) ?? [];
    list.push(geo);
    batches.set(material, list);
    if (geo !== original) original.dispose();
    parent.remove(m);
  }
  for (const [material, geometries] of batches) {
    const geo = geometries.length === 1 ? geometries[0]! : mergeGeometries(geometries);
    const mesh = part(parent, geo, material);
    mesh.castShadow = shadow;
    if (geometries.length !== 1) for (const g of geometries) g.dispose();
  }
}

export function release(root: Object3D): void {
  root.traverse((obj) => {
    if ("geometry" in obj && obj.geometry instanceof BufferGeometry) obj.geometry.dispose();
    if (obj instanceof InstancedMesh) obj.dispose();
  });
  root.removeFromParent();
}
