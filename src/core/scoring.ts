export type Stars = 1 | 2 | 3;

export interface TurnScore {
  failures: number;
  bonusHeard: boolean;
  /** The child ran out of attempts and picked the answer. Choices offered for a technical fault do not count. */
  usedChoices: boolean;
}

/** 3 stars: one attempt per turn on average. 2 stars: up to two. 1 star: more, or an answer was picked. */
export function starsFor(turns: TurnScore[]): Stars {
  if (turns.length === 0 || turns.some((turn) => turn.usedChoices)) return 1;
  const attempts = turns.reduce((sum, turn) => sum + 1 + Math.max(0, turn.failures - (turn.bonusHeard ? 1 : 0)), 0);
  const average = attempts / turns.length;
  if (average <= 1) return 3;
  return average <= 2 ? 2 : 1;
}
