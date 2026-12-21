import * as THREE from 'three';

type FrameCallback = (time: number, delta: number) => void;
interface Tween {
  elapsed: number;
  duration: number;
  update: (progress: number) => void;
  done: () => void;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Owns the renderer, the camera and the clock. Knows nothing about what is in the scene. */
export class SceneManager {
  readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  private readonly callbacks: FrameCallback[] = [];
  private tweens: Tween[] = [];
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Tablets have very dense screens; drawing every pixel would cost most of the frame budget.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  onFrame(callback: FrameCallback): void {
    this.callbacks.push(callback);
  }

  /** Calls `update` with an eased 0 to 1 over `seconds`. */
  tween(seconds: number, update: (progress: number) => void): Promise<void> {
    return new Promise((done) => this.tweens.push({ elapsed: 0, duration: seconds, update, done }));
  }

  private frame(now: number): void {
    // A long pause, such as a hidden tab, must not make animations jump.
    const delta = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    this.callbacks.forEach((callback) => callback(now / 1000, delta));
    const running = this.tweens;
    this.tweens = [];
    for (const tween of running) {
      tween.elapsed += delta;
      const progress = Math.min(tween.elapsed / tween.duration, 1);
      tween.update(smooth(progress));
      if (progress < 1) this.tweens.push(tween);
      else tween.done();
    }
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // On narrow screens the camera steps back so that the whole counter stays visible.
    const distance = 7.4 * Math.max(1, 1.25 / this.camera.aspect);
    this.camera.position.set(0, 2.5, distance);
    // Aimed above the counter, so the speech bubble does not cover the bear.
    this.camera.lookAt(0, 1.5, 0);
    this.camera.updateProjectionMatrix();
  }
}
