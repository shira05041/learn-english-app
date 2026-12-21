import { hintAtLeast } from '../core/hintLadder';
import type { RunnerState } from '../core/missionRunner';
import type { Mission } from '../core/schema';
import { english, h, speakerButton } from './dom';

export interface GameActions {
  onMic: () => void;
  onLeave: () => void;
  onChoose: (answer: string) => void;
  onHear: (line: 'npc' | 'goal' | 'hint' | 'model' | 'modelSlow') => void;
  onHearChoice: (answer: string) => void;
}

const MIC_LABELS: Partial<Record<RunnerState['status'], string>> = {
  awaiting_input: 'ללחוץ ולדבר',
  listening: 'מקשיבים...',
  evaluating: 'חושבים...',
};

/** Draws a mission. Holds no rules: everything shown follows from the runner's state. */
export class GameScreen {
  readonly element: HTMLElement;
  private readonly dots: HTMLElement[];
  private readonly bubble = h('div', { class: 'bubble' });
  private readonly goal = h('div', { class: 'goal' });
  private readonly help = h('div', { class: 'help' });
  private readonly heard = h('p', { class: 'heard', 'aria-live': 'polite' });
  private readonly mic: HTMLButtonElement;
  private readonly micLabel = h('span', { class: 'mic-label' });
  private readonly micArea: HTMLElement;
  private words: HTMLElement[] = [];

  constructor(
    mission: Mission,
    private readonly actions: GameActions,
    speechEnabled: boolean,
  ) {
    this.dots = mission.turns.map(() => h('span', { class: 'dot' }));
    this.mic = h(
      'button',
      { type: 'button', class: 'mic', 'aria-label': 'מיקרופון', onclick: actions.onMic },
      h('span', { class: 'ring' }),
      h('span', { class: 'mic-icon', 'aria-hidden': 'true' }, '🎤'),
    );
    this.micArea = h('div', { class: 'mic-area', hidden: !speechEnabled }, this.heard, this.mic, this.micLabel);
    this.element = h(
      'main',
      { class: 'screen game' },
      h(
        'header',
        { class: 'topbar' },
        h('button', { type: 'button', class: 'round', 'aria-label': 'חזרה למפה', onclick: actions.onLeave }, '🏠'),
        h('div', { class: 'dots', 'aria-hidden': 'true' }, ...this.dots),
      ),
      this.bubble,
      h('section', { class: 'bottom' }, this.help, this.goal, this.micArea),
    );
  }

  render(state: RunnerState): void {
    const { status, turn, turnIndex } = state;
    const ready = status === 'awaiting_input';
    this.element.dataset.status = status;
    this.dots.forEach((dot, i) => {
      dot.className = `dot${i < turnIndex || status === 'complete' ? ' done' : i === turnIndex ? ' now' : ''}`;
    });

    this.bubble.replaceChildren(
      english(turn.npc_line),
      speakerButton('להשמיע שוב את הדוב', () => this.actions.onHear('npc'), !ready),
    );
    this.goal.replaceChildren(
      h('span', { class: 'icon', 'aria-hidden': 'true' }, turn.goal_icon),
      h('span', { class: 'goal-text' }, turn.goal_he),
      speakerButton('להשמיע שוב את המטרה', () => this.actions.onHear('goal'), !ready),
    );
    this.renderHelp(state, ready);

    this.mic.disabled = !ready;
    this.micLabel.textContent = MIC_LABELS[status] ?? '';
    if (status !== 'listening') this.setLevel(null);
    if (status === 'npc_speaking' || status === 'listening') this.showHeard('');
  }

  showHeard(text: string): void {
    this.heard.replaceChildren(...(text ? [english(text)] : []));
  }

  showMessage(text: string): void {
    this.heard.textContent = text;
  }

  /** Microphone loudness, or null when it is unknown and the ring should pulse by itself. */
  setLevel(level: number | null): void {
    this.mic.classList.toggle('metered', level !== null);
    if (level !== null) this.mic.style.setProperty('--level', level.toFixed(2));
  }

  /** Marks the word being spoken in the written sentence. */
  highlight(index: number | null): void {
    this.words.forEach((word, i) => word.classList.toggle('speaking', i === index));
  }

  private renderHelp({ status, turn, hintLevel, choices }: RunnerState, ready: boolean): void {
    this.words = [];
    this.help.replaceChildren();
    if (status === 'success' || status === 'complete') return;

    if (hintAtLeast(hintLevel, 'repeat')) {
      this.words = turn.hints.model_sentence.split(/\s+/).map((word) => h('span', { class: 'word' }, word));
      this.help.append(
        h(
          'div',
          { class: 'help-row sentence' },
          h('span', { lang: 'en', dir: 'ltr', class: 'model' }, ...this.words),
          speakerButton('להשמיע את המשפט לאט', () => this.actions.onHear('modelSlow'), !ready),
        ),
      );
    } else if (hintAtLeast(hintLevel, 'listen')) {
      this.help.append(
        h(
          'button',
          { type: 'button', class: 'help-row listen', disabled: !ready, onclick: () => this.actions.onHear('model') },
          '🔊 איך אומרים?',
        ),
      );
    }
    if (hintLevel === 'hint_he' || hintLevel === 'listen') {
      this.help.append(
        h(
          'div',
          { class: 'help-row' },
          h('span', {}, '💡 ', turn.hints.he),
          speakerButton('להשמיע שוב את הרמז', () => this.actions.onHear('hint'), !ready),
        ),
      );
    }
    if (choices) {
      this.help.append(
        h(
          'ul',
          { class: 'choices' },
          ...choices.map((choice) =>
            h(
              'li',
              {},
              h(
                'button',
                { type: 'button', class: 'choice', disabled: !ready, onclick: () => this.actions.onChoose(choice) },
                english(choice),
              ),
              speakerButton('להשמיע את התשובה', () => this.actions.onHearChoice(choice), !ready),
            ),
          ),
        ),
      );
    }
  }
}
