import * as THREE from 'three';
import type { SceneManager } from './sceneManager';
import { ball, box, mesh } from './shapes';

const FUR = 0x9a6238;
const LIGHT_FUR = 0xe2bd8d;
const DARK = 0x33221a;
const APRON = 0x2f7d6b;
const ARM_REST = 0.35;

/** The bear shopkeeper, built from simple shapes. */
export class Bear {
  readonly root = new THREE.Group();
  /** Loudness of the bear's voice, 0 to 1. */
  voiceLevel: () => number = () => 0;

  private readonly head = new THREE.Group();
  private readonly mouth: THREE.Mesh;
  private readonly eyes: THREE.Mesh[];
  private readonly rightArm: THREE.Group;
  private readonly leftArm: THREE.Group;
  private mouthOpen = 0;

  constructor(private readonly manager: SceneManager) {
    const body = ball(0.85, FUR, [0, 0.95, 0]);
    body.scale.set(1, 1.15, 0.85);
    const apron = ball(0.8, APRON, [0, 0.88, 0.14]);
    apron.scale.set(0.88, 1.08, 0.85);
    this.root.add(body, apron);

    this.head.position.set(0, 2.2, 0.05);
    const skull = ball(0.68, FUR);
    skull.scale.set(1.08, 0.95, 0.95);
    const muzzle = ball(0.32, LIGHT_FUR, [0, -0.16, 0.52]);
    muzzle.scale.set(1.15, 0.85, 0.8);
    const nose = ball(0.1, DARK, [0, -0.02, 0.8]);
    nose.scale.set(1.3, 0.85, 0.8);
    this.mouth = ball(0.12, 0x8c3b34, [0, -0.27, 0.735]);
    this.eyes = [-0.25, 0.25].map((x) => ball(0.075, DARK, [x, 0.12, 0.6]));
    const glints = [-0.225, 0.275].map((x) => ball(0.022, 0xffffff, [x, 0.15, 0.665]));
    const ears = [-0.52, 0.52].flatMap((x) => [ball(0.22, FUR, [x, 0.5, 0]), ball(0.13, LIGHT_FUR, [x, 0.5, 0.13])]);
    const hat = new THREE.Group();
    hat.add(
      mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.24, 24), 0xf4ead6, [0, 0, 0]),
      mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.07, 24), APRON, [0, -0.1, 0]),
    );
    hat.position.set(0, 0.68, 0);
    this.head.add(skull, muzzle, nose, this.mouth, ...this.eyes, ...glints, ...ears, hat);
    this.root.add(this.head);

    this.rightArm = this.makeArm(-1);
    this.leftArm = this.makeArm(1);
    this.root.add(box([0.5, 0.06, 0.04], 0xf4ead6, [0, 1.25, 0.82]));

    manager.onFrame((time, delta) => this.idle(time, delta));
  }

  async wave(): Promise<void> {
    const arm = this.rightArm;
    await this.manager.tween(0.3, (p) => (arm.rotation.z = -ARM_REST - p * 2.1));
    await this.manager.tween(1, (p) => (arm.rotation.z = -ARM_REST - 2.1 + Math.sin(p * Math.PI * 6) * 0.3));
    await this.manager.tween(0.3, (p) => (arm.rotation.z = -ARM_REST - (1 - p) * 2.1));
  }

  async rejoice(): Promise<void> {
    await this.manager.tween(0.9, (p) => {
      this.root.position.y = Math.abs(Math.sin(p * Math.PI * 2)) * 0.22;
      const lift = Math.sin(p * Math.PI) * 2;
      this.rightArm.rotation.z = -ARM_REST - lift;
      this.leftArm.rotation.z = ARM_REST + lift;
    });
  }

  /** A gentle tilt and nod after a wrong answer. */
  async encourage(): Promise<void> {
    await this.manager.tween(0.9, (p) => {
      this.head.rotation.z = Math.sin(p * Math.PI) * 0.2;
      this.head.rotation.x = Math.sin(p * Math.PI * 2) * 0.1;
    });
  }

  private makeArm(side: 1 | -1): THREE.Group {
    const arm = new THREE.Group();
    arm.position.set(side * 0.72, 1.5, 0.1);
    const limb = mesh(new THREE.CapsuleGeometry(0.17, 0.55, 6, 14), FUR, [0, -0.36, 0]);
    arm.add(limb, ball(0.2, LIGHT_FUR, [0, -0.74, 0.03]));
    arm.rotation.z = side * ARM_REST;
    this.root.add(arm);
    return arm;
  }

  private idle(time: number, delta: number): void {
    this.root.scale.y = 1 + Math.sin(time * 1.8) * 0.008;
    this.head.rotation.y = Math.sin(time * 0.6) * 0.09;
    const blinking = time % 3.7 < 0.13;
    this.eyes.forEach((eye) => (eye.scale.y = blinking ? 0.1 : 1));
    this.mouthOpen += (this.voiceLevel() - this.mouthOpen) * Math.min(1, delta * 18);
    this.mouth.scale.set(1, 0.18 + this.mouthOpen * 0.9, 0.5);
  }
}
