import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PLACES, type Place } from '../core/city';
import { mergeStatic } from './shapes';

/*
 * The city of the map: a toy town on a floating island. One instance lives for the whole visit,
 * and its canvas moves into each new map screen.
 */

const ROAD = '#475069';
const CURB = '#e9edf5';
const GLASS = '#2b3a55';
const WHITE = '#ffffff';
const CORAL = '#ff5a4e';
const SUN = '#ffc93c';
const TEAL = '#0f9d88';

/** From the target to the camera. Its length is the starting distance. */
const CAMERA_OFFSET = new THREE.Vector3(44, 48, 58);
const FLY_SECONDS = 0.9;
/** Slightly under the 30 frames per second the game aims for. */
const MIN_FPS = 28;
const QUALITY = [
  { pixelRatio: 1.5, shadows: true },
  { pixelRatio: 1, shadows: false },
  { pixelRatio: 0.6, shadows: false },
];

const materials = new Map<string, THREE.MeshStandardMaterial>();
function paint(color: string, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = color + JSON.stringify(options);
  let material = materials.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...options });
    materials.set(key, material);
  }
  return material;
}

const geometries = new Map<string, THREE.BufferGeometry>();
function shared(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = make();
    geometries.set(key, geometry);
  }
  return geometry;
}

function put(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(x, y, z);
  result.castShadow = true;
  result.receiveShadow = true;
  parent.add(result);
  return result;
}

/** A rounded box standing on `y`. */
function box(parent: THREE.Object3D, w: number, h: number, d: number, color: string, x: number, y: number, z: number, radius = 0.3): THREE.Mesh {
  const r = Math.min(radius, w / 2, h / 2, d / 2);
  const geometry = shared(`box ${w} ${h} ${d} ${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r));
  return put(parent, geometry, paint(color), x, y + h / 2, z);
}

function ball(parent: THREE.Object3D, radius: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  return put(parent, shared(`ball ${radius}`, () => new THREE.SphereGeometry(radius, 20, 14)), paint(color), x, y, z);
}

/** An upright cylinder standing on `y`. */
function cylinder(parent: THREE.Object3D, radius: number, h: number, color: string, x: number, y: number, z: number, segments = 20): THREE.Mesh {
  const geometry = shared(`cylinder ${radius} ${h} ${segments}`, () => new THREE.CylinderGeometry(radius, radius, h, segments));
  return put(parent, geometry, paint(color), x, y + h / 2, z);
}

function wheel(parent: THREE.Object3D, radius: number, x: number, z: number): void {
  const tyre = cylinder(parent, radius, 0.4, '#2a2f40', x, 0, z, 14);
  tyre.rotation.x = Math.PI / 2;
  tyre.position.y = radius;
}

function tree(parent: THREE.Object3D, x: number, z: number, size = 1, color = '#3fae5a'): void {
  cylinder(parent, 0.22 * size, 1.4 * size, '#9a6b47', x, 0, z, 8);
  const crown = put(parent, shared('crown', () => new THREE.IcosahedronGeometry(1.3, 0)), paint(color, { flatShading: true }), x, 2.2 * size, z);
  crown.scale.setScalar(size);
}

/** Each building faces the viewer (+z) and stands on the place's spot. */
const BUILDINGS: Record<string, (g: THREE.Group) => void> = {
  fruit_shop: (g) => {
    box(g, 8, 4.4, 6, '#ffd166', 0, 0, 0, 0.5);
    box(g, 8.6, 0.6, 6.6, WHITE, 0, 4.4, 0);
    box(g, 5, 2.4, 0.2, GLASS, 0, 0.6, 3.05, 0.1);
    for (let i = 0; i < 6; i++) box(g, 1.4, 0.2, 1.8, i % 2 ? WHITE : CORAL, -3.5 + i * 1.4, 3.1, 3.6, 0.08).rotation.x = 0.45;
    ['#ff4b4b', SUN, '#7ed957', '#ff8a3d'].forEach((fruit, c) => {
      const x = -3 + c * 2;
      box(g, 1.6, 0.8, 1.2, '#c98b5a', x, 0, 4.6, 0.15);
      for (let k = 0; k < 3; k++) ball(g, 0.32, fruit, x - 0.45 + k * 0.45, 1, 4.6);
    });
    ball(g, 1.3, '#ff4b4b', 0, 6.3, 0);
    cylinder(g, 0.12, 0.8, '#7a4a2a', 0, 7.4, 0, 8);
    ball(g, 0.4, '#4cc26a', 0.5, 7.9, 0).scale.set(1.3, 0.5, 0.8);
  },
  library: (g) => {
    box(g, 10, 5.4, 7, '#4d7cfe', 0, 0, 0, 0.5);
    box(g, 10.6, 0.6, 7.6, WHITE, 0, 5.4, 0);
    box(g, 7, 3.6, 0.2, '#bfe0ff', 0, 0.4, 3.55, 0.1);
    for (let i = 0; i < 4; i++) cylinder(g, 0.3, 4.2, WHITE, -3 + i * 2, 0, 3.9, 14);
    box(g, 10, 0.4, 2, CURB, 0, 0, 4.2, 0.1);
    [CORAL, SUN, TEAL].forEach((cover, i) => {
      const book = new THREE.Group();
      box(book, 4.2 - i * 0.4, 0.8, 3 - i * 0.2, cover, 0, 0, 0, 0.12);
      box(book, 4 - i * 0.4, 0.6, 2.9 - i * 0.2, '#fffaf0', 0.1, 0.1, 0, 0.06);
      book.position.set(i % 2 ? -0.3 : 0.3, 6 + i * 0.85, 0);
      book.rotation.y = (i - 1) * 0.25;
      g.add(book);
    });
  },
  bus_station: (g) => {
    box(g, 6, 0.35, 2.4, TEAL, 0, 2.8, 0, 0.12);
    cylinder(g, 0.12, 2.8, CURB, -2.7, 0, -0.9, 8);
    cylinder(g, 0.12, 2.8, CURB, 2.7, 0, -0.9, 8);
    put(g, shared('glass', () => new RoundedBoxGeometry(5.6, 2.4, 0.12, 2, 0.05)), paint('#bfe8ff', { transparent: true, opacity: 0.55 }), 0, 1.5, -1.05);
    box(g, 4, 0.4, 0.8, WHITE, 0, 0.6, -0.5, 0.15);
    cylinder(g, 0.1, 3.8, CURB, 3.8, 0, 0.8, 8);
    cylinder(g, 0.6, 0.15, SUN, 3.8, 3.8, 0.8, 24).rotation.x = Math.PI / 2;
    const bus = new THREE.Group();
    box(bus, 8, 2.8, 2.6, SUN, 0, 0.5, 0, 0.6);
    box(bus, 7, 1, 2.66, GLASS, -0.2, 2, 0, 0.25);
    box(bus, 8.04, 0.3, 2.64, CORAL, 0, 1.2, 0, 0.1);
    for (const x of [-2.6, 2.6]) for (const z of [-1.2, 1.2]) wheel(bus, 0.6, x, z);
    bus.position.set(0, 0, -5.2);
    g.add(bus);
  },
  bakery: (g) => {
    box(g, 6, 4, 5.5, '#ff8fab', 0, 0, 0, 0.5);
    box(g, 6.6, 0.5, 6.1, WHITE, 0, 4, 0, 0.25);
    box(g, 3.6, 2.2, 0.2, GLASS, 0, 0.6, 2.8, 0.1);
    put(g, shared('loaf', () => new THREE.CapsuleGeometry(1.1, 2.6, 6, 16)), paint('#e0a458'), 0, 5.6, 0).rotation.z = Math.PI / 2;
    for (let i = -1; i <= 1; i++) box(g, 0.18, 0.2, 1.4, '#c7843a', i, 6.55, 0, 0.08).rotation.y = 0.5;
  },
  park: (g) => {
    box(g, 10, 0.3, 8, '#6cc35a', 0, -0.1, 0, 0.6);
    cylinder(g, 1.8, 0.5, CURB, 0, 0, 0, 28);
    cylinder(g, 1.45, 0.52, '#5cc3ff', 0, 0.02, 0, 28);
    cylinder(g, 0.3, 1.4, CURB, 0, 0, 0, 12);
    ball(g, 0.45, '#5cc3ff', 0, 1.6, 0);
    tree(g, -3.8, -2.6, 1.1);
    tree(g, 4, -2.4, 0.9, '#58c46a');
    tree(g, -3.6, 2.8, 0.8, '#2f9e55');
    tree(g, 3.8, 2.6, 1.2);
    box(g, 2.4, 0.2, 0.8, '#c98b5a', 0, 0.6, 3.2, 0.08);
    box(g, 2.4, 0.8, 0.2, '#c98b5a', 0, 0.6, 3.6, 0.08);
  },
};

function island(city: THREE.Group): void {
  box(city, 66, 3, 66, '#7bc96a', 0, -3.6, 0, 1.4);
  box(city, 64, 1.2, 64, '#9edc7f', 0, -1.2, 0, 0.6);
  const roads: [number, number, number, number][] = [[0, 0, 60, 4], [0, 0, 4, 60], [0, -22, 48, 4], [0, 22, 48, 4], [-22, 0, 4, 48], [22, 0, 4, 48]];
  for (const [x, z, w, d] of roads) {
    box(city, w + 1.2, 0.3, d + 1.2, CURB, x, -0.2, z, 0.2);
    box(city, w, 0.32, d, ROAD, x, -0.18, z, 0.15);
  }
  const dash = (x: number, z: number, along: boolean) => box(city, along ? 1.4 : 0.25, 0.05, along ? 0.25 : 1.4, WHITE, x, 0.14, z, 0.05);
  for (let i = -28; i <= 28; i += 3.5) {
    if (Math.abs(i) < 2.5) continue;
    dash(i, 0, true);
    dash(0, i, false);
    if (Math.abs(i) > 20) continue;
    for (const side of [-22, 22]) {
      dash(i, side, true);
      dash(side, i, false);
    }
  }

  // A skyline behind the city, and a few low buildings between the places.
  const towers = ['#e9edf5', '#ffd9cf', '#cfe2ff', '#fff3c4', '#d9f5ec'];
  for (let i = 0; i < 9; i++) {
    const x = -26 + i * 6.5;
    const h = 6 + ((i * 7) % 5) * 2.4;
    box(city, 5, h, 5, towers[i % 5]!, x, 0, -28, 0.5);
    for (let y = 1.4; y < h - 1; y += 1.8) box(city, 4.2, 0.6, 0.1, GLASS, x, y, -25.45, 0.05);
  }
  for (let i = 0; i < 6; i++) {
    const z = -18 + i * 7;
    const h = 5 + ((i * 5) % 4) * 2.2;
    box(city, 5, h, 5, towers[(i + 2) % 5]!, -28, 0, z, 0.5);
    for (let y = 1.4; y < h - 1; y += 1.8) box(city, 0.1, 0.6, 4.2, GLASS, -25.45, y, z, 0.05);
  }
  box(city, 4, 3.4, 4, '#ffc0a8', -4.5, 0, -17, 0.5);
  box(city, 4, 5, 4, '#cfe2ff', 18, 0, -18, 0.5);
  box(city, 5, 3, 4, '#ffc0a8', 16, 0, 15, 0.5);
  const trees: [number, number, number][] = [
    [-17, -5, 1], [-5, -6, 0.8], [5, -5, 0.9], [17, -5, 1], [5, 16, 1], [16, 9, 0.8], [-17, 17, 1.1],
    [27, 27, 1.2], [27, 12, 1], [12, 27, 1], [-12, 27, 1.1], [27, -10, 0.9], [-27, 27, 1], [27, -27, 1],
  ];
  for (const [x, z, size] of trees) tree(city, x, z, size);
}

function makeCar(): THREE.Group {
  const car = new THREE.Group();
  box(car, 3, 1, 1.7, CORAL, 0, 0.35, 0, 0.4);
  box(car, 1.7, 0.8, 1.5, GLASS, -0.2, 1.2, 0, 0.3);
  for (const x of [-0.9, 0.9]) for (const z of [-0.8, 0.8]) wheel(car, 0.38, x, z);
  return car;
}

/** A small friendly robot that waits at the place of the next mission. */
function makeBuddy(): THREE.Group {
  const buddy = new THREE.Group();
  ball(buddy, 0.9, WHITE, 0, 1.1, 0);
  box(buddy, 1.3, 0.6, 0.3, '#1d2440', 0, 0.7, 0.78, 0.25);
  ball(buddy, 0.12, '#5ce1ff', -0.3, 1.0, 0.95);
  ball(buddy, 0.12, '#5ce1ff', 0.3, 1.0, 0.95);
  cylinder(buddy, 0.05, 0.6, '#c3c8d8', 0, 1.9, 0, 6);
  ball(buddy, 0.18, CORAL, 0, 2.55, 0);
  return buddy;
}

function makeCloud(): THREE.Group {
  const cloud = new THREE.Group();
  for (const [x, y, r] of [[0, 0, 2.2], [2.4, -0.4, 1.7], [-2.3, -0.5, 1.6], [0.8, 1.2, 1.5]] as const) {
    ball(cloud, r, WHITE, x, y, 0).castShadow = false;
  }
  return cloud;
}

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class CityScene {
  readonly canvas = document.createElement('canvas');
  /** Called with a place id when the child taps its building. */
  onPick: (id: string) => void = () => {};
  /** Called after every drawn frame, to move what is drawn over the canvas. */
  onFrame: () => void = () => {};

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  private readonly hitBoxes: THREE.Mesh[] = [];
  private readonly car = makeCar();
  private readonly buddy = makeBuddy();
  private readonly clouds: THREE.Group[] = [];
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly clock = new THREE.Clock();
  private readonly point = new THREE.Vector3();
  private inset = { side: 0, bottom: 0 };
  private fly: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private cheering = 0;
  private time = 0;
  private quality = 0;
  private measured = { frames: 0, seconds: 0 };

  constructor(lowGraphics: boolean) {
    this.canvas.className = 'city';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !lowGraphics, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene.fog = new THREE.Fog(0xc9ecff, 90, 170);
    this.scene.add(new THREE.HemisphereLight(0xdff3ff, 0x9fbf8a, 1.6));
    this.sun.position.set(-24, 44, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    const city = new THREE.Group();
    island(city);
    for (const place of PLACES) {
      const building = new THREE.Group();
      building.position.set(place.x, 0, place.z);
      BUILDINGS[place.id]?.(building);
      city.add(building);
      this.addHitBox(building, place);
    }
    // Everything that never moves is drawn in a few calls.
    this.scene.add(mergeStatic(city));

    this.scene.add(this.car, this.buddy);
    for (const [x, y, z, size] of [[-20, 22, -10, 1.4], [18, 26, 5, 1], [0, 24, -30, 1.2], [-34, 20, 20, 1]] as const) {
      const cloud = makeCloud();
      cloud.position.set(x, y, z);
      cloud.scale.setScalar(size);
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
    this.driveCar(0);

    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      enablePan: false,
      minDistance: 30,
      maxDistance: 95,
      minPolarAngle: 0.35,
      maxPolarAngle: 1.15,
    });
    this.camera.position.copy(CAMERA_OFFSET);
    this.listenForTaps();
    this.setQuality(lowGraphics ? QUALITY.length - 1 : 0);
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  /** Starts drawing inside `container`. */
  attach(container: HTMLElement): void {
    container.prepend(this.canvas);
    this.clock.getDelta();
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  detach(): void {
    this.renderer.setAnimationLoop(null);
    this.canvas.remove();
  }

  /** Pixels hidden by a panel at the inline start side, or at the bottom, so that the city centres in what is left. */
  setInset(side: number, bottom: number): void {
    this.inset = { side, bottom };
    this.resize();
  }

  focus(id: string, animate: boolean): void {
    const place = PLACES.find((p) => p.id === id);
    if (!place) return;
    const to = new THREE.Vector3(place.x, 0, place.z);
    if (animate && !this.still.matches) {
      this.fly = { from: this.controls.target.clone(), to, t: 0 };
      return;
    }
    this.fly = null;
    this.camera.position.add(to.clone().sub(this.controls.target));
    this.controls.target.copy(to);
  }

  /** The robot stands in front of the place, a little to its right. */
  placeBuddy(id: string): void {
    const place = PLACES.find((p) => p.id === id);
    if (!place) return;
    this.buddy.position.set(place.x + 3, 0, place.z + 6.5);
    this.buddy.rotation.y = 0.5;
  }

  cheer(): void {
    this.cheering = 2.4;
  }

  /** Where the top of a place appears, in CSS pixels from the canvas's top left corner. */
  project(id: string): ScreenPoint {
    const place = PLACES.find((p) => p.id === id)!;
    this.point.set(place.x, place.top + 1.6, place.z).project(this.camera);
    return {
      x: ((this.point.x + 1) / 2) * this.canvas.clientWidth,
      y: ((1 - this.point.y) / 2) * this.canvas.clientHeight,
      visible: this.point.z < 1,
    };
  }

  private addHitBox(building: THREE.Group, place: Place): void {
    const bounds = new THREE.Box3().setFromObject(building);
    const size = bounds.getSize(new THREE.Vector3());
    const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
    bounds.getCenter(hit.position);
    hit.userData.place = place.id;
    this.hitBoxes.push(hit);
    this.scene.add(hit);
  }

  private listenForTaps(): void {
    const ray = new THREE.Raycaster();
    let down: [number, number] | null = null;
    this.canvas.addEventListener('pointerdown', (event) => (down = [event.clientX, event.clientY]));
    this.canvas.addEventListener('pointerup', (event) => {
      // A drag turns the city; only a tap picks a place.
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 8) return;
      const rect = this.canvas.getBoundingClientRect();
      const at = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(at, this.camera);
      const hit = ray.intersectObjects(this.hitBoxes)[0];
      if (hit) this.onPick(hit.object.userData.place as string);
    });
  }

  /** Round the ring road, counter-clockwise as seen from above. */
  private driveCar(distance: number): void {
    const R = 21;
    const length = 8 * R;
    const d = ((distance % length) + length) % length;
    const side = Math.floor(d / (2 * R));
    const f = (d % (2 * R)) - R;
    const [x, z] = ([[f, R], [R, -f], [-f, -R], [-R, f]] as const)[side]!;
    this.car.position.set(x, 0, z);
    this.car.rotation.y = (side * Math.PI) / 2;
  }

  private frame(): void {
    const elapsed = this.clock.getDelta();
    const delta = Math.min(elapsed, 0.05);
    this.adaptQuality(elapsed);
    if (!this.still.matches) {
      this.time += delta;
      this.driveCar(this.time * 9);
      const hop = this.cheering > 0 ? 1.4 : 0.35;
      const speed = this.cheering > 0 ? 7 : 3;
      this.buddy.position.y = Math.abs(Math.sin(this.time * speed)) * hop;
      for (const [i, cloud] of this.clouds.entries()) {
        cloud.position.x += delta * (0.4 + i * 0.1);
        if (cloud.position.x > 44) cloud.position.x = -44;
      }
    }
    this.cheering = Math.max(0, this.cheering - delta);
    if (this.fly) {
      this.fly.t = Math.min(1, this.fly.t + delta / FLY_SECONDS);
      const eased = 1 - (1 - this.fly.t) ** 3;
      const next = this.fly.from.clone().lerp(this.fly.to, eased);
      this.camera.position.add(next.clone().sub(this.controls.target));
      this.controls.target.copy(next);
      if (this.fly.t === 1) this.fly = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.onFrame();
  }

  /** Draws less detail on devices that cannot keep up. Never goes back up, to avoid flickering between levels. */
  private adaptQuality(elapsed: number): void {
    if (elapsed > 1 || this.quality === QUALITY.length - 1) return;
    this.measured.frames++;
    this.measured.seconds += elapsed;
    if (this.measured.seconds < 2) return;
    const fps = this.measured.frames / this.measured.seconds;
    this.measured = { frames: 0, seconds: 0 };
    if (fps < MIN_FPS) this.setQuality(this.quality + 1);
  }

  private setQuality(quality: number): void {
    this.quality = quality;
    const { pixelRatio, shadows } = QUALITY[quality]!;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, pixelRatio));
    this.sun.castShadow = shadows;
    this.resize();
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < 700 ? 46 : 34;
    // The panel sits at the inline start, which is the right side in Hebrew; the city moves away from it.
    this.camera.setViewOffset(width, height, this.inset.side / 2, this.inset.bottom / 2.5, width, height);
    this.camera.updateProjectionMatrix();
  }
}
