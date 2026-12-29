import type { MissionResult } from '../core/missionRunner';
import type { Mission } from '../core/schema';
import { h, starRow } from './dom';

export function rewardScreen(mission: Mission, { stars, coins }: MissionResult, onContinue: () => void): HTMLElement {
  const { collectible } = mission.reward;
  return h(
    'main',
    { class: 'screen reward' },
    h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 24 }, () => h('i'))),
    h(
      'div',
      { class: 'card' },
      h('h1', {}, 'כל הכבוד!'),
      starRow(stars),
      h('p', { class: 'prize' }, h('span', { class: 'icon', 'aria-hidden': 'true' }, collectible.icon), collectible.name_he),
      h('p', { class: 'coins' }, `🪙 +${coins}`),
      h('button', { type: 'button', class: 'primary big', onclick: onContinue }, 'להמשיך'),
    ),
  );
}
