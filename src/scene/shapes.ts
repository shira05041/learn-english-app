import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const materials = new Map<number, THREE.MeshStandardMaterial>();

/** One shared material per color keeps the number of shaders and draw state changes low. */
export function paint(color: number): THREE.MeshStandardMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    materials.set(color, material);
  }
  return material;
}

export function mesh(
  geometry: THREE.BufferGeometry,
  color: number,
  [x, y, z]: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, paint(color));
  result.position.set(x, y, z);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

export function ball(radius: number, color: number, position?: [number, number, number]): THREE.Mesh {
  return mesh(new THREE.SphereGeometry(radius, 24, 16), color, position);
}

export function box(size: [number, number, number], color: number, position?: [number, number, number]): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(...size), color, position);
}

interface Batch {
  sample: THREE.Mesh;
  parts: THREE.BufferGeometry[];
}

/** Joins parts that never move into one mesh per material, so the whole shop takes a few draw calls instead of hundreds. */
export function mergeStatic(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const batches = new Map<string, Batch>();
  root.traverse((item) => {
    if (!(item instanceof THREE.Mesh)) return;
    const part = item as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    const key = `${part.material.uuid} ${part.castShadow}`;
    const batch: Batch = batches.get(key) ?? { sample: part, parts: [] };
    batch.parts.push(part.geometry.clone().applyMatrix4(part.matrixWorld));
    batches.set(key, batch);
  });
  const merged = new THREE.Group();
  for (const { sample, parts } of batches.values()) {
    // Some shapes, such as rounded boxes, come without an index, and merging needs all or none to have one.
    const mixed = parts.some((part) => part.index) && parts.some((part) => !part.index);
    const joined = new THREE.Mesh(mergeGeometries(mixed ? parts.map((part) => (part.index ? part.toNonIndexed() : part)) : parts), sample.material);
    joined.castShadow = sample.castShadow;
    joined.receiveShadow = sample.receiveShadow;
    merged.add(joined);
  }
  return merged;
}
