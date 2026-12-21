import { loadMissions } from './loadMissions';

const { missions, problems } = loadMissions();
if (problems.length > 0) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'));
  process.exit(1);
}
console.log(`✓ ${missions.length} missions, ${missions.reduce((sum, m) => sum + m.turns.length, 0)} turns`);
