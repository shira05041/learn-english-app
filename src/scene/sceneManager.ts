import * as THREE from 'three';

type FrameCallback = (time: number, delta: number) => void;
interface Tween {
  elapsed: number;
  duration: number;
  update: (progress: number) => void;
  done: () => void;
}

/** Drawing quality from best to cheapest. Tablets have very dense screens, so even the best is capped. */
const QUALITY = [
  { pixelRatio: 1.5, shadows: true },
  { pixelRatio: 1, shadows: true },
  { pixelRatio: 0.75, shadows: false },
  { pixelRatio: 0.4, shadows: false },
];
/** Slightly under the 30 frames per second the game aims for. */
const MIN_FPS = 28;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Owns the renderer, the camera and the clock. Knows nothing about what is in the scene. */
export class SceneManager {
  readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  private readonly callbacks: FrameCallback[] = [];
  private tweens: Tween[] = [];
  private last = 0;
  private quality = 0;
  private measured = { frames: 0, seconds: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    lowGraphics = false,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowGraphics, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.setQuality(lowGraphics ? QUALITY.length - 1 : 0);
    this.setActive(true);
  }

  setActive(active: boolean): void {
    // One frame is drawn before stopping, so that the slow first drawing does not delay a mission.
    if (!active) this.renderer.render(this.scene, this.camera);
    this.last = performance.now();
    this.renderer.setAnimationLoop(active ? (now) => this.frame(now) : null);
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
    const elapsed = Math.max(0, now - this.last) / 1000;
    const delta = Math.min(elapsed, 0.5);
    this.last = now;
    this.adaptQuality(elapsed);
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

  /** Draws less detail on devices that cannot keep up. Never goes back up, to avoid flickering between levels. */
  private adaptQuality(elapsed: number): void {
    // Longer gaps come from loading or a hidden tab, not from drawing.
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
    if (!shadows) {
      this.scene.traverse((item) => {
        if (item instanceof THREE.DirectionalLight) item.castShadow = false;
      });
    }
    this.resize();
  }

  /** Whether lights added now should cast shadows. */
  get shadows(): boolean {
    return QUALITY[this.quality]!.shadows;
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
