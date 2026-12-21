import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/core/evaluator';
import { tokenize, withinOneEdit } from '../../src/core/normalize';
import type { AcceptRules } from '../../src/core/schema';

const apple: AcceptRules = {
  any_of: [['apple']],
  none_of: ['dont', 'no'],
  bonus: ['please'],
  aliases: { apple: ['april'] },
  examples: ['Apple'],
};
const two: AcceptRules = {
  any_of: [['orange', 'grapes'], ['fruit']],
  none_of: [],
  bonus: [],
  aliases: {},
  examples: ['fruit'],
};

describe('tokenize', () => {
  it('strips case, punctuation and apostrophes and spells out digits', () => {
    expect(tokenize("I DON’T want 3 apples, it's fine!")).toEqual([
      'i', 'dont', 'want', 'three', 'apples', 'its', 'fine',
    ]);
  });
  it('returns nothing for silence or Hebrew', () => {
    expect(tokenize('  ... ')).toEqual([]);
    expect(tokenize('תפוח')).toEqual([]);
  });
});

describe('withinOneEdit', () => {
  it.each([
    ['apple', 'apple', true],
    ['appl', 'apple', true],
    ['applle', 'apple', true],
    ['apply', 'apple', true],
    ['april', 'apple', false],
    ['aplpe', 'apple', false],
  ])('%s / %s -> %s', (a, b, expected) => expect(withinOneEdit(a, b)).toBe(expected));
});

describe('evaluate', () => {
  it.each(['Can I have an apple, please?', 'please apple', 'I would like two apples please'])(
    'accepts "%s"',
    (text) => expect(evaluate([text], apple)).toMatchObject({ outcome: 'success', bonusHeard: true }),
  );
  it('is partial without the bonus word, and full when no bonus is defined', () => {
    expect(evaluate(['an apple'], apple).outcome).toBe('partial');
    expect(evaluate(['fruit'], two).outcome).toBe('success');
  });
  it('accepts aliases and near misses', () => {
    expect(evaluate(['april please'], apple).outcome).toBe('success');
    expect(evaluate(['aple please'], apple).outcome).toBe('success');
  });
  it('does not fuzzy-match short words', () => {
    expect(evaluate(['bed'], { ...apple, any_of: [['red']] }).reason).toBe('missing_word');
  });
  it('requires every word of a group', () => {
    expect(evaluate(['an orange'], two).reason).toBe('missing_word');
    expect(evaluate(['grapes and an orange'], two).outcome).toBe('success');
  });
  it('rejects negation', () => {
    expect(evaluate(["I don't want an apple"], apple).reason).toBe('forbidden_word');
  });
  it('uses weaker alternatives, but never to undo a negation', () => {
    expect(evaluate(['a pull', 'apple'], apple)).toMatchObject({ outcome: 'partial', transcript: 'apple' });
    expect(evaluate(["don't want apple", 'want apple'], apple).reason).toBe('forbidden_word');
  });
  it('reports empty recognition', () => {
    expect(evaluate([], apple).reason).toBe('empty');
    expect(evaluate(['', ' '], apple).reason).toBe('empty');
  });
});
