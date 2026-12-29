import * as THREE from 'three';
import type { AnimationName } from '../core/schema';
import { Bear } from './npc';
import type { SceneManager } from './sceneManager';
import { ball, box, mergeStatic, mesh } from './shapes';

type FruitName = 'apple' | 'banana' | 'orange' | 'grapes';

const COUNTER_TOP = 1.02;
const WOOD = 0xb9814f;
const DARK_WOOD = 0x8d5c34;

const FRUITS: Record<FruitName, () => THREE.Object3D> = {
  apple: () => group(
    ball(0.17, 0xd63a32),
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1), DARK_WOOD, [0, 0.2, 0]),
    flattened(ball(0.06, 0x4e9a3d, [0.06, 0.2, 0])),
  ),
  orange: () => group(ball(0.17, 0xf28c28), flattened(ball(0.04, 0x4e9a3d, [0, 0.17, 0]))),
  banana: () => {
    const bunch = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const fruit = mesh(new THREE.TorusGeometry(0.2, 0.05, 10, 16, Math.PI * 0.8), 0xf6cf3f, [0, -0.05, (i - 1) * 0.09]);
      fruit.rotation.z = 0.3;
      bunch.add(fruit);
    }
    return bunch;
  },
  grapes: () => {
    const bunch = new THREE.Group();
    const rows = [5, 4, 3, 1];
    rows.forEach((count, row) => {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + row;
        const spread = count === 1 ? 0 : 0.035 * count * 0.62;
        bunch.add(ball(0.07, 0x7a4b9e, [Math.cos(angle) * spread, 0.12 - row * 0.085, Math.sin(angle) * spread]));
      }
    });
    bunch.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12), 0x4e9a3d, [0, 0.22, 0]));
    return bunch;
  },
};

const CRATES: { fruit: FruitName; x: number }[] = [
  { fruit: 'apple', x: -2.35 },
  { fruit: 'banana', x: -1.4 },
  { fruit: 'orange', x: 1.4 },
  { fruit: 'grapes', x: 2.35 },
];
const BASKET = new THREE.Vector3(0, COUNTER_TOP, 1.35);

export class FruitShopScene {
  private readonly bear: Bear;
  /** Fruits and coins added while playing. */
  private readonly moved = new THREE.Group();

  constructor(private readonly manager: SceneManager) {
    const { scene } = manager;
    scene.background = new THREE.Color(0x8fdcf0);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(3, 6, 6);
    sun.castShadow = manager.shadows;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -1 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xbfd8a0, 1.7));

    scene.add(mergeStatic(this.buildShop()));
    this.bear = new Bear(manager);
    this.bear.root.position.z = -0.25;
    const bearHolder = new THREE.Group();
    bearHolder.position.y = 0.28;
    bearHolder.add(this.bear.root);
    scene.add(bearHolder, this.moved);
  }

  setVoiceLevel(level: () => number): void {
    this.bear.voiceLevel = level;
  }

  /** Empties the basket for a new mission. */
  reset(): void {
    this.moved.clear();
  }

  setActive(active: boolean): void {
    this.manager.setActive(active);
  }

  encourage(): Promise<void> {
    return this.bear.encourage();
  }

  async play(animation: AnimationName): Promise<void> {
    switch (animation) {
      case 'bear_wave':
        return this.bear.wave();
      case 'bear_happy':
        return this.bear.rejoice();
      case 'coins_to_bear':
        return this.payCoins();
      default:
        return this.fruitToBasket(animation.replace('_to_basket', '') as FruitName);
    }
  }

  private async fruitToBasket(name: FruitName): Promise<void> {
    const fruit = FRUITS[name]();
    const crate = CRATES.find((item) => item.fruit === name)!;
    const from = new THREE.Vector3(crate.x, COUNTER_TOP + 0.55, 1.15);
    const slot = this.moved.children.length;
    const to = BASKET.clone().add(new THREE.Vector3((slot % 2 === 0 ? -1 : 1) * 0.16, 0.24, 0));
    this.moved.add(fruit);
    await this.fly(fruit, from, to, 1.1);
    await this.bear.rejoice();
  }

  private async payCoins(): Promise<void> {
    await Promise.all(
      Array.from({ length: 5 }, async (_, i) => {
        const coin = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 20), 0xf2bf3b);
        coin.visible = false;
        this.moved.add(coin);
        await this.manager.tween(0.01 + i * 0.14, () => {});
        coin.visible = true;
        const to = new THREE.Vector3(0.62, COUNTER_TOP + 0.03 + i * 0.035, 1.2);
        await this.fly(coin, new THREE.Vector3(0.9, 0.7, 3), to, 0.7);
      }),
    );
    await this.bear.rejoice();
  }

  private fly(item: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, seconds: number): Promise<void> {
    return this.manager.tween(seconds, (p) => {
      item.position.lerpVectors(from, to, p);
      item.position.y += Math.sin(p * Math.PI) * 0.8;
      item.rotation.y = p * Math.PI * 2;
    });
  }

  private buildShop(): THREE.Group {
    const shop = new THREE.Group();
    // The stall stands outdoors, in the same green world as the map.
    shop.add(box([80, 0.1, 60], 0x6cc25a, [0, -0.05, 0]));
    const hills: [number, number, number, number][] = [
      [-13, -20, 8, 0x93d3b4], [2, -24, 9, 0xa9dfc8], [15, -20, 8, 0x93d3b4], [-7, -13, 4, 0x6fc48a], [9, -13, 4.4, 0x6fc48a],
    ];
    for (const [x, z, radius, color] of hills) {
      const hill = ball(radius, color, [x, 0, z]);
      hill.scale.y = 0.62;
      shop.add(hill);
    }
    for (const [x, y] of [[-5.5, 6.6], [5.2, 7.4]] as const) {
      for (const [side, size] of [[-1, 0.6], [0, 0.95], [1, 0.7]] as const) shop.add(ball(size, 0xffffff, [x + side, y, -15]));
    }
    for (const x of [-3.55, -1.55, 1.55, 3.55]) shop.add(box([0.12, 3.9, 0.12], DARK_WOOD, [x, 1.95, -1.6]));

    for (const y of [1.75, 2.75]) {
      shop.add(box([2, 0.09, 0.45], WOOD, [-2.55, y, -1.6]), box([2, 0.09, 0.45], WOOD, [2.55, y, -1.6]));
    }
    const jars = [0xd9674e, 0xe9b949, 0x6ca36a, 0x5b8fb0];
    for (let i = 0; i < 12; i++) {
      const x = (i % 6 < 3 ? -3.15 : 1.95) + (i % 3) * 0.6;
      const y = i < 6 ? 2.0 : 3.0;
      shop.add(
        mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.38, 18), jars[(i * 3) % 4]!, [x, y, -1.55]),
        mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 18), DARK_WOOD, [x, y + 0.23, -1.55]),
      );
    }

    for (let i = 0; i < 14; i++) {
      const stripe = box([0.5, 0.07, 1.3], i % 2 === 0 ? 0xd9544a : 0xfff6e6, [-3.25 + i * 0.5, 3.95, 0.3]);
      stripe.rotation.x = 0.35;
      // Its shadow would darken the bear.
      stripe.castShadow = false;
      shop.add(stripe);
    }

    shop.add(box([6.6, 0.12, 1.5], WOOD, [0, COUNTER_TOP - 0.06, 1]), box([6.3, 0.95, 1.2], DARK_WOOD, [0, 0.47, 1]));
    for (let i = 0; i < 9; i++) shop.add(box([0.62, 0.8, 0.05], WOOD, [-2.72 + i * 0.68, 0.46, 1.61]));

    for (const { fruit, x } of CRATES) shop.add(this.makeCrate(fruit, x));
    shop.add(this.makeBasket());
    return shop;
  }

  private makeCrate(name: FruitName, x: number): THREE.Group {
    const crate = new THREE.Group();
    crate.add(
      box([0.84, 0.05, 0.7], DARK_WOOD, [0, 0.02, 0]),
      box([0.84, 0.24, 0.05], WOOD, [0, 0.13, 0.34]),
      box([0.84, 0.24, 0.05], WOOD, [0, 0.13, -0.34]),
      box([0.05, 0.24, 0.7], WOOD, [-0.4, 0.13, 0]),
      box([0.05, 0.24, 0.7], WOOD, [0.4, 0.13, 0]),
    );
    const spots: [number, number, number][] = [
      [-0.2, 0.22, 0.15], [0.2, 0.22, 0.15], [-0.2, 0.22, -0.17], [0.2, 0.22, -0.17], [0, 0.46, 0],
    ];
    spots.forEach((spot, i) => {
      const fruit = FRUITS[name]();
      fruit.position.set(...spot);
      fruit.rotation.y = i * 1.3;
      crate.add(fruit);
    });
    crate.position.set(x, COUNTER_TOP, 1.05);
    crate.rotation.x = 0.12;
    return crate;
  }

  private makeBasket(): THREE.Group {
    const side = mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.3, 28, 1, true), 0xd8a660, [0, 0.15, 0]);
    side.material = new THREE.MeshStandardMaterial({ color: 0xd8a660, roughness: 0.9, side: THREE.DoubleSide });
    const rim = mesh(new THREE.TorusGeometry(0.42, 0.035, 10, 32), DARK_WOOD, [0, 0.3, 0]);
    rim.rotation.x = Math.PI / 2;
    const handle = mesh(new THREE.TorusGeometry(0.4, 0.03, 10, 24, Math.PI), DARK_WOOD, [0, 0.3, 0]);
    const basket = group(side, rim, handle, mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 28), DARK_WOOD, [0, 0.02, 0]));
    basket.position.copy(BASKET);
    return basket;
  }
}

function group(...children: THREE.Object3D[]): THREE.Group {
  return new THREE.Group().add(...children);
}

function flattened(leaf: THREE.Mesh): THREE.Mesh {
  leaf.scale.set(1.3, 0.35, 0.8);
  return leaf;
}
