import type { Mission } from '../core/schema';
import type { ProgressStore } from '../storage/progressStore';
import { h, speakerButton, starRow } from './dom';

interface MapOptions {
  missions: Mission[];
  store: ProgressStore;
  onPlay: (mission: Mission) => void;
  onReadTitle: (mission: Mission) => void;
  onReadHeading: () => void;
  onParents: () => void;
}

export function missionMap({ missions, store, onPlay, onReadTitle, onReadHeading, onParents }: MapOptions): HTMLElement {
  const { coins, collection, missions: done } = store.progress;
  const collected = missions.filter((mission) => collection.includes(mission.reward.collectible.id));
  const next = missions.find((mission, i) => store.isUnlocked(missions, i) && !(mission.id in done));

  return h(
    'main',
    { class: 'screen map' },
    h(
      'header',
      { class: 'topbar' },
      h('span', { class: 'pill', 'aria-label': `${coins} מטבעות` }, '🪙 ', h('b', {}, String(coins))),
      h('button', { type: 'button', class: 'pill button', onclick: onParents }, '👤 להורים'),
    ),
    h('div', { class: 'heading' }, h('h1', {}, 'במה נשחק היום?'), speakerButton('להשמיע את השאלה', onReadHeading)),
    h(
      'ol',
      { class: 'missions' },
      ...missions.map((mission, i) => {
        const unlocked = store.isUnlocked(missions, i);
        return h(
          'li',
          { class: `card mission${mission === next ? ' next' : ''}` },
          h(
            'button',
            { type: 'button', class: 'play', disabled: !unlocked, onclick: () => onPlay(mission) },
            h('span', { class: 'icon', 'aria-hidden': 'true' }, unlocked ? mission.icon : '🔒'),
            h('span', { class: 'title' }, mission.title_he),
            starRow(done[mission.id]?.stars ?? 0),
          ),
          speakerButton(`להשמיע: ${mission.title_he}`, () => onReadTitle(mission)),
        );
      }),
    ),
    collected.length > 0 &&
      h(
        'section',
        { class: 'card collection', 'aria-label': 'האוסף שלי' },
        h('h2', {}, 'האוסף שלי'),
        ...collected.map(({ reward: { collectible } }) =>
          h('span', { class: 'collectible', title: collectible.name_he }, collectible.icon),
        ),
      ),
  );
}
