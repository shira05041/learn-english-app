import { tokenize, withinOneEdit } from './normalize';
import type { AcceptRules } from './schema';

export type FailureReason = 'empty' | 'missing_word' | 'forbidden_word';

export interface Evaluation {
  /** success: goal met. partial: goal met, but the optional bonus word was not said. fail: try again. */
  outcome: 'success' | 'partial' | 'fail';
  reason?: FailureReason;
  /** The alternative the decision is based on. */
  transcript: string;
  bonusHeard: boolean;
}

const FUZZY_MIN_LENGTH = 5;

function isWordOrPlural(token: string, word: string): boolean {
  return token === word || token === `${word}s` || token === `${word}es`;
}

export function hearsWord(tokens: string[], word: string, aliases: string[] = []): boolean {
  return tokens.some(
    (token) =>
      isWordOrPlural(token, word) ||
      aliases.includes(token) ||
      (word.length >= FUZZY_MIN_LENGTH && withinOneEdit(token, word)),
  );
}

/**
 * Decides whether speech meets the turn's goal.
 * `alternatives` are the recognizer's guesses, best first.
 */
export function evaluate(alternatives: string[], accept: AcceptRules): Evaluation {
  const candidates = alternatives
    .map((transcript) => ({ transcript, tokens: tokenize(transcript) }))
    .filter((candidate) => candidate.tokens.length > 0);

  const best = candidates[0];
  if (!best) return { outcome: 'fail', reason: 'empty', transcript: '', bonusHeard: false };

  const isForbidden = (tokens: string[]) =>
    accept.none_of.some((word) => tokens.some((token) => isWordOrPlural(token, word)));

  // The best guess has the final say on forbidden words. Otherwise a weaker guess that dropped
  // the "don't" would turn a refusal into a request.
  if (isForbidden(best.tokens)) {
    return { outcome: 'fail', reason: 'forbidden_word', transcript: best.transcript, bonusHeard: false };
  }

  for (const { transcript, tokens } of candidates) {
    if (isForbidden(tokens)) continue;
    const goalMet = accept.any_of.some((group) => group.every((word) => hearsWord(tokens, word, accept.aliases[word])));
    if (!goalMet) continue;
    const bonusHeard = accept.bonus.some((word) => hearsWord(tokens, word));
    return { outcome: accept.bonus.length === 0 || bonusHeard ? 'success' : 'partial', transcript, bonusHeard };
  }
  return { outcome: 'fail', reason: 'missing_word', transcript: best.transcript, bonusHeard: false };
}
