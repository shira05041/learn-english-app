import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLACES, placeOf } from '../src/core/city';
import type { Mission } from '../src/core/schema';
import { validateMission } from '../src/core/validateMission';

const DIR = join(import.meta.dirname, '../content/missions');

export function loadMissions(): { missions: Mission[]; problems: string[] } {
  const missions: Mission[] = [];
  const problems: string[] = [];
  for (const file of readdirSync(DIR).filter((name) => name.endsWith('.json')).sort()) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
    } catch (error) {
      problems.push(`${file}: not valid JSON (${(error as Error).message})`);
      continue;
    }
    const result = validateMission(raw);
    problems.push(...result.problems.map((problem) => `${file}: ${problem}`));
    if (!result.mission) continue;
    if (`${result.mission.id}.json` !== file) {
      problems.push(`${file}: id "${result.mission.id}" must match the file name`);
    }
    if (!placeOf(result.mission)) {
      problems.push(`${file}: location "${result.mission.location}" is not a place of the city (${PLACES.map((p) => p.id).join(', ')})`);
    }
    missions.push(result.mission);
  }
  const orders = missions.map((mission) => `${mission.world}/${mission.order}`);
  if (new Set(orders).size !== orders.length) problems.push('two missions share the same world and order');
  if (missions.length === 0) problems.push('no missions found');
  return { missions, problems };
}
