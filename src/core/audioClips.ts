import type { Mission } from './schema';

export interface Clip {
  /** Path under public/audio, without extension. */
  key: string;
  text: string;
  voice: 'npc' | 'narrator';
  slow?: boolean;
}

/** Spoken messages that are not tied to a mission. */
export const SYSTEM_LINES = {
  choose_mission: 'במה נשחק היום?',
  not_heard: 'לא שמעתי. אפשר לנסות שוב בקול רם.',
  almost: 'כמעט! בואו ננסה שוב.',
  other_word: 'נאמר משהו אחר. בואו ננסה שוב.',
  listen: 'בואו נקשיב איך אומרים.',
  repeat: 'עכשיו נגיד את זה ביחד.',
  pick: 'אפשר לבחור את התשובה הנכונה.',
  fault: 'יש תקלה קטנה. בינתיים אפשר לבחור תשובה.',
  place_locked: 'המקום הזה עוד סגור. קודם מסיימים את המשימות שלפניו.',
  place_soon: 'המקום הזה ייפתח בקרוב.',
  mission_done: 'כל הכבוד! המשימה הושלמה!',
} as const;
export type SystemLine = keyof typeof SYSTEM_LINES;

export function systemClip(line: SystemLine): Clip {
  return { key: `system/${line}`, text: SYSTEM_LINES[line], voice: 'narrator' };
}

export function titleClip(mission: Mission): Clip {
  return { key: `${mission.id}/title`, text: mission.title_he, voice: 'narrator' };
}

export interface TurnClips {
  npc: Clip;
  goal: Clip;
  hint: Clip;
  model: Clip;
  modelSlow: Clip;
  /** In the order of the content file, not the shuffled order on screen. */
  choices: Clip[];
  reply: Clip | null;
}

export function turnClips(mission: Mission, turnIndex: number): TurnClips {
  const turn = mission.turns[turnIndex]!;
  const clip = (field: string, text: string, voice: Clip['voice']): Clip => ({
    key: `${mission.id}/${turn.id}/${field}`,
    text,
    voice,
  });
  return {
    npc: clip('npc', turn.npc_line, 'npc'),
    goal: clip('goal', turn.goal_he, 'narrator'),
    hint: clip('hint', turn.hints.he, 'narrator'),
    model: clip('model', turn.hints.model_sentence, 'npc'),
    modelSlow: { ...clip('model_slow', turn.hints.model_sentence, 'npc'), slow: true },
    choices: turn.hints.choices.map((text, i) => clip(`choice_${i}`, text, 'npc')),
    reply: turn.on_success.npc_reply ? clip('reply', turn.on_success.npc_reply, 'npc') : null,
  };
}

/** Every line the game can speak. */
export function allClips(missions: Mission[]): Clip[] {
  return [
    ...(Object.keys(SYSTEM_LINES) as SystemLine[]).map(systemClip),
    ...missions.flatMap((mission) => [
      titleClip(mission),
      ...mission.turns.flatMap((_, i) => {
        const { choices, reply, ...rest } = turnClips(mission, i);
        return [...Object.values(rest), ...choices, ...(reply ? [reply] : [])];
      }),
    ]),
  ];
}
