import type { AudioManager } from '../audio/audioManager';
import { SYSTEM_LINES, systemClip, titleClip, type Clip } from '../core/audioClips';
import { placeOf, placeStatuses, type PlaceState, type PlaceStatus } from '../core/city';
import type { Mission } from '../core/schema';
import type { CityScene } from '../scene/cityScene';
import type { ProgressStore } from '../storage/progressStore';
import { h, speakerButton, starRow } from './dom';

interface MapOptions {
  missions: Mission[];
  store: ProgressStore;
  audio: AudioManager;
  /** The mission the child comes back from. */
  from: Mission | null;
  /** That mission was just completed for the first time, so the next one opens in front of the child. */
  celebrate: boolean;
  lowGraphics: boolean;
  onPlay: (mission: Mission) => void;
  onParents: () => void;
}

const STATE_LABEL: Record<PlaceState, string> = {
  done: 'הושלם',
  next: 'המשימה הבאה',
  open: 'אפשר לשחק',
  locked: 'עוד סגור',
  soon: 'בקרוב',
};

const ICON_PATHS: Record<PlaceState, string> = {
  done: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
  next: '<path d="M12 2l3 7 7 .6-5.4 4.6 1.7 7.3L12 17.8 5.7 21.5l1.7-7.3L2 9.6 9 9z" fill="#fff"/>',
  open: '<path d="M8 5v14l11-7z" fill="#fff"/>',
  locked: '<g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></g>',
  soon: '<g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></g>',
};

function icon(state: PlaceState): HTMLElement {
  const holder = h('b', { 'aria-hidden': 'true' });
  holder.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18">${ICON_PATHS[state]}</svg>`;
  return holder;
}

/** Below this width the panel becomes a sheet at the bottom. */
const NARROW = 760;
/** Time to see the finished place before the camera moves on to the next one. */
const CELEBRATE_PAUSE_MS = 1300;

let city: Promise<CityScene | null> | null = null;

/** The city is built once per visit. Without WebGL the map is a plain list of places. */
function loadCity(lowGraphics: boolean): Promise<CityScene | null> {
  city ??= import('../scene/cityScene')
    .then(({ CityScene }) => new CityScene(lowGraphics))
    .catch((error: unknown) => {
      console.warn('3D city is unavailable', error);
      return null;
    });
  return city;
}

/** The map: a city where every place holds missions. */
export function cityMap({ missions, store, audio, from, celebrate, lowGraphics, onPlay, onParents }: MapOptions): HTMLElement {
  const { collection, missions: done } = store.progress;
  const unlocked = missions.map((_, i) => store.isUnlocked(missions, i));
  const completed = missions.map((mission) => mission.id in done);
  const statuses = placeStatuses(missions, unlocked, completed);
  const next = completed.indexOf(false);
  const collected = missions.filter((mission) => collection.includes(mission.reward.collectible.id));

  const statusOf = (id: string | undefined) => statuses.find((status) => status.place.id === id);
  const fromStatus = from ? statusOf(placeOf(from)?.id) : undefined;
  const nextStatus = statuses.find((status) => status.state === 'next');
  const playable = (status: PlaceStatus | undefined) => status && status.state !== 'locked' && status.state !== 'soon';
  const start = (playable(fromStatus) ? fromStatus : nextStatus ?? statuses.find(playable) ?? statuses[0])!;
  /** The child just finished the last mission of a place, so the camera moves on to the next one. */
  const movesOn = celebrate && fromStatus && nextStatus && fromStatus !== nextStatus;

  let selected = start;
  let scene: CityScene | null = null;

  const read = (clip: Clip) => {
    audio.unlock();
    void audio.play(clip);
  };

  const pins = statuses.map((status) =>
    h(
      'button',
      {
        type: 'button',
        class: `pin ${status.state}`,
        'aria-label': `${status.place.name_he}, ${STATE_LABEL[status.state]}`,
        onclick: () => select(status, true),
      },
      icon(status.state),
      status.place.name_he,
    ),
  );

  const panel = h('section', { class: 'panel', 'aria-live': 'polite' });
  const coinPill = h('span', { class: 'pill', role: 'img', 'aria-label': `${store.progress.coins} מטבעות` }, '🪙 ', h('b', {}, String(store.progress.coins)));

  const screen = h(
    'main',
    { class: 'screen map loading' },
    h('div', { class: 'pins' }, ...pins),
    h(
      'header',
      { class: 'topbar' },
      h(
        'div',
        { class: 'belongings' },
        coinPill,
        collected.length > 0 &&
          h(
            'span',
            { class: 'pill', role: 'group', 'aria-label': 'האוסף שלי' },
            ...collected.map(({ reward: { collectible } }) =>
              h('span', { class: 'collectible', role: 'img', title: collectible.name_he, 'aria-label': collectible.name_he }, collectible.icon),
            ),
          ),
      ),
      h(
        'div',
        { class: 'heading' },
        h('h1', {}, SYSTEM_LINES.choose_mission),
        speakerButton('להשמיע את השאלה', () => read(systemClip('choose_mission'))),
      ),
      h('button', { type: 'button', class: 'pill button', onclick: onParents }, 'להורים'),
    ),
    panel,
  );

  function missionRow(index: number): HTMLElement {
    const mission = missions[index]!;
    const open = unlocked[index]!;
    const isNext = index === next;
    const opened = celebrate && isNext && !movesOn;
    return h(
      'li',
      { class: `mission${isNext ? ' next' : ''}${open ? '' : ' locked'}${opened ? ' opened' : ''}` },
      h('span', { class: 'icon', 'aria-hidden': 'true' }, mission.icon),
      h('span', { class: 'about' }, h('span', { class: 'title' }, mission.title_he), starRow(done[mission.id]?.stars ?? 0)),
      speakerButton(`להשמיע: ${mission.title_he}`, () => read(titleClip(mission))),
      h(
        'button',
        {
          type: 'button',
          class: `play${isNext ? ' primary' : ''}`,
          disabled: !open,
          'aria-label': open ? `לשחק: ${mission.title_he}` : `${mission.title_he}: עוד סגור`,
          onclick: () => {
            audio.unlock();
            onPlay(mission);
          },
        },
        open ? (completed[index] ? 'שוב' : 'יוצאים!') : '🔒',
      ),
    );
  }

  function renderPanel(): void {
    const { place, state } = selected;
    const body: HTMLElement[] = [];
    if (state === 'soon' || state === 'locked') {
      const line = state === 'soon' ? 'place_soon' : 'place_locked';
      body.push(h('p', { class: 'closed' }, h('span', {}, SYSTEM_LINES[line]), speakerButton('להשמיע', () => read(systemClip(line)))));
    } else {
      body.push(h('ol', { class: 'missions' }, ...selected.missions.map(missionRow)));
    }
    panel.replaceChildren(
      h('div', { class: 'place' }, h('span', { class: `chip ${state}` }, STATE_LABEL[state]), h('h2', {}, place.name_he)),
      ...body,
    );
  }

  function select(status: PlaceStatus, animate: boolean): void {
    audio.unlock();
    selected = status;
    pins.forEach((pin, i) => pin.classList.toggle('selected', statuses[i] === status));
    renderPanel();
    scene?.focus(status.place.id, animate);
  }

  function fitAroundPanel(): void {
    if (!scene) return;
    const narrow = screen.clientWidth < NARROW;
    scene.setInset(narrow ? 0 : panel.offsetWidth + 24, narrow ? panel.offsetHeight + 16 : 0);
  }

  function placePins(): void {
    if (!scene) return;
    if (!screen.isConnected) {
      // Another screen took the place of the map.
      scene.detach();
      resizing.disconnect();
      return;
    }
    statuses.forEach((status, i) => {
      const { x, y, visible } = scene!.project(status.place.id);
      const pin = pins[i]!;
      pin.style.visibility = visible ? '' : 'hidden';
      pin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    });
  }

  const resizing = new ResizeObserver(fitAroundPanel);
  resizing.observe(panel);
  resizing.observe(screen);

  select(start, false);
  void loadCity(lowGraphics).then((loaded) => {
    screen.classList.remove('loading');
    if (!loaded || !screen.isConnected) {
      if (!loaded) screen.classList.add('flat');
      return;
    }
    scene = loaded;
    scene.onFrame = placePins;
    scene.onPick = (id) => {
      const status = statusOf(id);
      if (status) select(status, true);
    };
    scene.attach(screen);
    scene.focus(selected.place.id, false);
    fitAroundPanel();
    if (!celebrate) {
      if (nextStatus) scene.placeBuddy(nextStatus.place.id);
      return;
    }
    scene.placeBuddy((fromStatus ?? selected).place.id);
    scene.cheer();
    if (!movesOn) return audio.effect('unlock');
    setTimeout(() => {
      if (!screen.isConnected || selected !== start) return;
      const index = statuses.indexOf(nextStatus);
      pins[index]!.classList.add('opened');
      audio.effect('unlock');
      scene!.placeBuddy(nextStatus.place.id);
      scene!.cheer();
      select(nextStatus, true);
    }, CELEBRATE_PAUSE_MS);
  });
  return screen;
}
