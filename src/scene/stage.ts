import type { AnimationName } from '../core/schema';

/** What the game needs from the 3D world. */
export interface Stage {
  play(animation: AnimationName): Promise<void>;
  encourage(): Promise<void>;
  setVoiceLevel(level: () => number): void;
  reset(): void;
  /** Drawing stops while another screen covers the scene. */
  setActive(active: boolean): void;
}

const EMPTY_STAGE: Stage = {
  play: async () => {},
  encourage: async () => {},
  setVoiceLevel: () => {},
  reset: () => {},
  setActive: () => {},
};

/** Speaking works without 3D, so a device that cannot draw the shop still gets a playable game. */
export async function createStage(canvas: HTMLCanvasElement, options: { showFps: boolean; lowGraphics: boolean }): Promise<Stage> {
  try {
    const [{ SceneManager }, { FruitShopScene }] = await Promise.all([
      import('./sceneManager'),
      import('./fruitShopScene'),
    ]);
    const manager = new SceneManager(canvas, options.lowGraphics);
    if (options.showFps) addFpsMeter(manager);
    return new FruitShopScene(manager);
  } catch (error) {
    console.warn('3D scene is unavailable', error);
    canvas.hidden = true;
    return EMPTY_STAGE;
  }
}

function addFpsMeter(manager: { onFrame(callback: (time: number) => void): void }): void {
  const label = document.createElement('div');
  label.className = 'fps';
  document.body.append(label);
  let frames = 0;
  let since = performance.now();
  manager.onFrame(() => {
    frames++;
    const now = performance.now();
    if (now - since < 1000) return;
    label.textContent = `${Math.round((frames * 1000) / (now - since))} fps`;
    frames = 0;
    since = now;
  });
}
