export type HintLevel = 'none' | 'hint_he' | 'listen' | 'repeat' | 'choices';

const LADDER: HintLevel[] = ['none', 'hint_he', 'listen', 'repeat', 'choices'];

/** Help grows with every failed attempt and stays at the strongest level from the fourth on. */
export function hintLevelFor(failures: number): HintLevel {
  return LADDER[Math.min(failures, LADDER.length - 1)]!;
}

export function hintAtLeast(level: HintLevel, minimum: HintLevel): boolean {
  return LADDER.indexOf(level) >= LADDER.indexOf(minimum);
}
