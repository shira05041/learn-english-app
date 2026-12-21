import * as THREE from 'three';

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
