import { describe, expect, it } from 'vitest';
import { loadMissions } from '../../scripts/loadMissions';
import { allClips } from '../../src/core/audioClips';
import { MissionRunner, type RunnerStatus } from '../../src/core/missionRunner';
import { starsFor } from '../../src/core/scoring';
import { validateMission } from '../../src/core/validateMission';

const { missions, problems } = loadMissions();
const mission = missions[0]!;

function say(runner: MissionRunner, ...alternatives: string[]) {
  runner.beginListening();
  runner.endListening();
  return runner.submitSpeech(alternatives);
}

/** The runner waiting for the child to ask for an apple. */
function atSecondTurn() {
  const runner = new MissionRunner(mission);
  runner.start();
  runner.npcDone();
  say(runner, 'hello');
  runner.advance();
  runner.npcDone();
  return runner;
}

describe('mission content', () => {
  it('is valid', () => expect(problems).toEqual([]));

  it('gives every spoken line its own audio path', () => {
    const keys = allClips(missions).map((clip) => clip.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is rejected when an example or a choice contradicts the rules', () => {
    const broken = structuredClone(mission);
    broken.turns[1]!.accept.examples = ['A pear.'];
    broken.turns[1]!.hints.choices = ['An apple.', 'Apple, please.', 'Hello!'];
    expect(validateMission(broken).problems).toHaveLength(2);
  });

  it.each(missions.map((m) => [m.id, m] as const))('%s can be completed with its model sentences', (_, m) => {
    const runner = new MissionRunner(m);
    runner.start();
    m.turns.forEach((turn, i) => {
      runner.npcDone();
      say(runner, turn.hints.model_sentence);
      expect(runner.state.status).toBe('success');
      const isLast = i === m.turns.length - 1;
      expect(runner.advance()).toEqual(isLast ? { missionId: m.id, stars: 3, coins: m.reward.coins } : null);
    });
  });
});

describe('MissionRunner', () => {
  it('goes through the documented states', () => {
    const seen: RunnerStatus[] = [];
    const runner = new MissionRunner(mission, (state) => seen.push(state.status));
    runner.start();
    runner.npcDone();
    say(runner, 'banana');
    runner.feedbackDone();
    say(runner, 'hello');
    expect(seen).toEqual([
      'npc_speaking', 'awaiting_input', 'listening', 'evaluating', 'feedback',
      'awaiting_input', 'listening', 'evaluating', 'success',
    ]);
  });

  it('strengthens the hint after every failure, up to choices', () => {
    const runner = atSecondTurn();
    for (const level of ['hint_he', 'listen', 'repeat', 'choices', 'choices']) {
      expect(say(runner, 'banana').missedWords).toEqual(['apple']);
      expect(runner.state.hintLevel).toBe(level);
      expect(runner.state.choices === null).toBe(level !== 'choices');
      runner.feedbackDone();
    }
    expect(runner.choose('An apple, please.').evaluation.outcome).toBe('success');
  });

  it('does not count silence', () => {
    const runner = atSecondTurn();
    expect(say(runner).missedWords).toEqual([]);
    expect(runner.state).toMatchObject({ status: 'feedback', failures: 0, hintLevel: 'none' });
  });

  it('offers choices on a fault without counting it, and only for this turn', () => {
    const runner = atSecondTurn();
    runner.beginListening();
    runner.reportFault('network');
    expect(runner.state).toMatchObject({ status: 'feedback', failures: 0, fault: 'network' });
    runner.feedbackDone();
    runner.choose('Good morning!');
    expect(runner.state.failures).toBe(0);
    runner.feedbackDone();
    runner.choose('An apple, please.');
    runner.advance();
    expect(runner.state).toMatchObject({ fault: null, choices: null, turnIndex: 2 });
  });

  it('withdraws fault choices once speech works again', () => {
    const runner = atSecondTurn();
    runner.reportFault('network');
    runner.feedbackDone();
    say(runner, 'banana');
    expect(runner.state).toMatchObject({ fault: null, choices: null, failures: 1 });
  });

  it('rejects calls that do not fit the state', () => {
    const runner = new MissionRunner(mission);
    expect(() => runner.beginListening()).toThrow();
    runner.start();
    expect(() => runner.beginListening()).toThrow();
    runner.npcDone();
    expect(() => runner.choose('Hello!')).toThrow();
  });
});

describe('starsFor', () => {
  const turn = (failures: number, bonusHeard = false, usedChoices = false) => ({ failures, bonusHeard, usedChoices });
  it.each([
    [[turn(0), turn(0)], 3],
    [[turn(1, true), turn(0)], 3],
    [[turn(1), turn(0)], 2],
    [[turn(2), turn(0)], 2],
    [[turn(3), turn(0)], 1],
    [[turn(0), turn(0, true, true)], 1],
  ])('case %#', (turns, stars) => expect(starsFor(turns)).toBe(stars));
});
