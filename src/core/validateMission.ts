import { evaluate } from './evaluator';
import { missionSchema, type Mission } from './schema';

/** Checks the shape of a mission file and that its own sentences agree with its rules. */
export function validateMission(raw: unknown): { mission: Mission | null; problems: string[] } {
  const parsed = missionSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      mission: null,
      problems: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    };
  }
  const mission = parsed.data;
  const problems: string[] = [];

  const seen = new Set<string>();
  for (const turn of mission.turns) {
    const report = (message: string) => problems.push(`turn "${turn.id}": ${message}`);
    if (seen.has(turn.id)) report('duplicate id');
    seen.add(turn.id);

    const passes = (sentence: string) => evaluate([sentence], turn.accept).outcome !== 'fail';
    for (const example of turn.accept.examples) {
      if (!passes(example)) report(`example "${example}" is rejected by the accept rules`);
    }
    if (!passes(turn.hints.model_sentence)) {
      report(`model_sentence "${turn.hints.model_sentence}" is rejected by the accept rules`);
    }

    const correct = turn.hints.choices.filter(passes);
    if (correct.length !== 1) report(`exactly one choice must be correct, found ${correct.length}`);
    if (new Set(turn.hints.choices).size !== turn.hints.choices.length) report('choices must differ');

    const keywords = new Set(turn.accept.any_of.flat());
    for (const key of Object.keys(turn.accept.aliases)) {
      if (!keywords.has(key)) report(`alias key "${key}" is not a word in any_of`);
    }
  }
  return { mission, problems };
}
