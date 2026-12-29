import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/800.css';
import './style.css';
import { AudioManager } from './audio/audioManager';
import { systemClip } from './core/audioClips';
import { missionSchema, type Mission } from './core/schema';
import { MissionSession } from './game/missionSession';
import { createStage } from './scene/stage';
import { createRecognizer } from './speech/createRecognizer';
import { AttemptLog } from './storage/attemptLog';
import { ProgressStore } from './storage/progressStore';
import { askMicrophoneConsent, openParentGate } from './ui/parentGate';
import { parentScreen } from './ui/parentScreen';
import { rewardScreen } from './ui/rewardScreen';
import { cityMap } from './ui/cityMap';

/*
 * Address options, for development and testing:
 *   ?stt=moonshine|web|mock   which speech recognizer to use
 *   ?silent                   no sound
 *   ?fps                      show the frame rate
 *   ?lowgraphics              start with the cheapest drawing quality
 */
const params = new URLSearchParams(location.search);
const app = document.querySelector<HTMLElement>('#app')!;
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;

const missions = Object.values(import.meta.glob('/content/missions/*.json', { eager: true, import: 'default' }))
  .map((raw) => missionSchema.parse(raw))
  .sort((a, b) => a.world - b.world || a.order - b.order);

const audio = new AudioManager(params.has('silent'));
const recognizer = await createRecognizer(params.get('stt'));
const store = new ProgressStore(localStorage);
const log = new AttemptLog();
const stageReady = createStage(canvas, { showFps: params.has('fps'), lowGraphics: params.has('lowgraphics') });
/** The parent chose to play without the microphone. Asked again on the next visit. */
let microphoneDeclined = false;
/** The map opens again at the place of this mission. */
let lastPlayed: Mission | null = null;

function show(screen: HTMLElement): void {
  app.replaceChildren(screen);
}

function showMap(celebrate = false): void {
  void stageReady.then((stage) => stage.setActive(false));
  show(
    cityMap({
      missions,
      store,
      audio,
      from: lastPlayed,
      celebrate,
      lowGraphics: params.has('lowgraphics'),
      onPlay: (mission) => void playMission(mission),
      onParents: () => void showParents(),
    }),
  );
}

async function microphoneAllowed(): Promise<boolean> {
  if (recognizer.engine === 'none' || microphoneDeclined) return false;
  if (store.progress.consent?.engine === recognizer.engine) return true;
  if (await askMicrophoneConsent(recognizer.engine)) {
    store.setConsent(recognizer.engine);
    return true;
  }
  microphoneDeclined = true;
  return false;
}

async function playMission(mission: Mission): Promise<void> {
  lastPlayed = mission;
  audio.unlock();
  audio.stop();
  const speechEnabled = await microphoneAllowed();
  const stage = await stageReady;
  stage.setActive(true);
  const session = new MissionSession(mission, { audio, recognizer, stage, store, log }, speechEnabled);
  show(session.screen.element);
  try {
    const result = await session.play();
    if (!result) return showMap();
    const firstTime = !(mission.id in store.progress.missions);
    store.completeMission(mission, result);
    audio.effect('coin');
    void audio.play(systemClip('mission_done'));
    show(
      rewardScreen(mission, result, () => {
        audio.stop();
        showMap(firstTime);
      }),
    );
  } catch (error) {
    console.error('The mission stopped unexpectedly', error);
    showMap();
  }
}

async function showParents(): Promise<void> {
  audio.stop();
  if (!(await openParentGate())) return;
  // Opening the parent area is the way back to the microphone question after declining it.
  microphoneDeclined = false;
  show(await parentScreen({ missions, store, log, engine: recognizer.engine, onClose: () => showMap() }));
}

showMap();
