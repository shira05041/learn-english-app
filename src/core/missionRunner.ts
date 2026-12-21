import { evaluate, hearsWord, type Evaluation } from './evaluator';
import { hintLevelFor, type HintLevel } from './hintLadder';
import { tokenize } from './normalize';
import type { Mission, Turn } from './schema';
import { starsFor, type Stars, type TurnScore } from './scoring';

export type RunnerStatus =
  | 'idle'
  | 'npc_speaking'
  | 'awaiting_input'
  | 'listening'
  | 'evaluating'
  | 'feedback'
  | 'success'
  | 'complete';

/** Faults that are not the child's: they never move the hint ladder. */
export type TechnicalFault = 'network' | 'permission' | 'unsupported';

export interface Attempt {
  missionId: string;
  turnId: string;
  /** 1 for the first counted attempt of the turn. */
  attempt: number;
  input: 'speech' | 'choice';
  alternatives: string[];
  evaluation: Evaluation;
  missedWords: string[];
  heardWords: string[];
}

export interface MissionResult {
  missionId: string;
  stars: Stars;
  coins: number;
}

export interface RunnerState {
  status: RunnerStatus;
  turnIndex: number;
  turn: Turn;
  failures: number;
  hintLevel: HintLevel;
  fault: TechnicalFault | null;
  /** Shuffled answers, present while picking an answer is allowed. */
  choices: string[] | null;
  lastEvaluation: Evaluation | null;
}

export class MissionRunner {
  private status: RunnerStatus = 'idle';
  private turnIndex = 0;
  private failures = 0;
  private fault: TechnicalFault | null = null;
  private lastEvaluation: Evaluation | null = null;
  private shuffled: string[] = [];
  private readonly scores: TurnScore[] = [];

  constructor(
    readonly mission: Mission,
    private readonly onChange: (state: RunnerState) => void = () => {},
    private readonly random: () => number = Math.random,
  ) {}

  get state(): RunnerState {
    const hintLevel = hintLevelFor(this.failures);
    return {
      status: this.status,
      turnIndex: this.turnIndex,
      turn: this.turn,
      failures: this.failures,
      hintLevel,
      fault: this.fault,
      choices: hintLevel === 'choices' || this.fault ? this.shuffled : null,
      lastEvaluation: this.lastEvaluation,
    };
  }

  start(): void {
    this.expect('idle');
    this.enterTurn(0);
  }

  /** The character finished its line and the goal was read out. */
  npcDone(): void {
    this.expect('npc_speaking');
    this.setStatus('awaiting_input');
  }

  beginListening(): void {
    this.expect('awaiting_input');
    this.setStatus('listening');
  }

  /** Recording ended and the recognizer is still working. */
  endListening(): void {
    if (this.status === 'listening') this.setStatus('evaluating');
  }

  submitSpeech(alternatives: string[]): Attempt {
    this.expect('listening', 'evaluating');
    // The microphone and the service worked, so an earlier fault is over.
    this.fault = null;
    return this.settle('speech', alternatives, evaluate(alternatives, this.turn.accept));
  }

  reportFault(fault: TechnicalFault): void {
    this.expect('awaiting_input', 'listening', 'evaluating');
    this.fault = fault;
    this.lastEvaluation = null;
    this.setStatus('feedback');
  }

  choose(answer: string): Attempt {
    this.expect('awaiting_input');
    if (!this.state.choices?.includes(answer)) throw new Error(`"${answer}" is not offered now`);
    return this.settle('choice', [answer], evaluate([answer], this.turn.accept));
  }

  /** The hint or message was presented; the child may try again. */
  feedbackDone(): void {
    this.expect('feedback');
    this.setStatus('awaiting_input');
  }

  /** The success reaction was presented. Returns the result when that was the last turn. */
  advance(): MissionResult | null {
    this.expect('success');
    if (this.turnIndex + 1 < this.mission.turns.length) {
      this.enterTurn(this.turnIndex + 1);
      return null;
    }
    this.setStatus('complete');
    return { missionId: this.mission.id, stars: starsFor(this.scores), coins: this.mission.reward.coins };
  }

  private get turn(): Turn {
    return this.mission.turns[this.turnIndex]!;
  }

  private settle(input: Attempt['input'], alternatives: string[], evaluation: Evaluation): Attempt {
    const tokens = tokenize(evaluation.transcript);
    const heard = (word: string) => hearsWord(tokens, word, this.turn.accept.aliases[word]);
    const spoke = input === 'speech' && evaluation.reason !== 'empty';
    const passed = evaluation.outcome !== 'fail';
    const attempt: Attempt = {
      missionId: this.mission.id,
      turnId: this.turn.id,
      attempt: this.failures + 1,
      input,
      alternatives,
      evaluation,
      missedWords: spoke && !passed ? this.turn.target_words.filter((word) => !heard(word)) : [],
      heardWords: spoke ? this.turn.target_words.filter(heard) : [],
    };

    this.lastEvaluation = evaluation;
    if (passed) {
      this.scores.push({
        failures: this.failures,
        bonusHeard: evaluation.bonusHeard,
        usedChoices: input === 'choice' && hintLevelFor(this.failures) === 'choices',
      });
      this.setStatus('success');
    } else {
      // Silence and answers picked because of a technical fault cost nothing.
      const free = evaluation.reason === 'empty' || (input === 'choice' && this.fault !== null);
      if (!free) this.failures++;
      this.setStatus('feedback');
    }
    return attempt;
  }

  private enterTurn(index: number): void {
    this.turnIndex = index;
    this.failures = 0;
    this.fault = null;
    this.lastEvaluation = null;
    this.shuffled = this.shuffle(this.turn.hints.choices);
    this.setStatus('npc_speaking');
  }

  private shuffle(items: string[]): string[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
  }

  private setStatus(status: RunnerStatus): void {
    this.status = status;
    this.onChange(this.state);
  }

  private expect(...allowed: RunnerStatus[]): void {
    if (!allowed.includes(this.status)) {
      throw new Error(`Mission runner is "${this.status}", expected ${allowed.join(' or ')}`);
    }
  }
}
