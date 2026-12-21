import { z } from 'zod';

export const ANIMATIONS = [
  'bear_wave',
  'bear_happy',
  'coins_to_bear',
  'apple_to_basket',
  'banana_to_basket',
  'orange_to_basket',
  'grapes_to_basket',
] as const;
export type AnimationName = (typeof ANIMATIONS)[number];

const slug = z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'lowercase letters, digits, - and _ only');
const text = z.string().trim().min(1);
const word = z.string().regex(/^[a-z]+$/, 'one lowercase English word, without punctuation');

const acceptSchema = z.strictObject({
  /** The answer passes when every word of at least one group is heard. */
  any_of: z.array(z.array(word).min(1)).min(1),
  /** Hearing any of these words rejects the answer. */
  none_of: z.array(word).default([]),
  /** Not required to advance. Hearing one of them forgives one failed attempt in the star count. */
  bonus: z.array(word).default([]),
  /** Words the recognizer tends to return in place of a keyword. */
  aliases: z.record(word, z.array(word)).default({}),
  examples: z.array(text).min(1),
});

const turnSchema = z.strictObject({
  id: slug,
  npc_line: text,
  goal_he: text,
  goal_icon: text,
  accept: acceptSchema,
  /** Words this turn practises; failures on them feed the child's weak words. */
  target_words: z.array(word).min(1),
  phrase_hints: z.array(text).min(1),
  hints: z.strictObject({
    he: text,
    model_sentence: text,
    choices: z.array(text).length(3),
  }),
  on_success: z.strictObject({
    animation: z
      .union([z.enum(ANIMATIONS), z.array(z.enum(ANIMATIONS)).min(1)])
      .transform((value) => (Array.isArray(value) ? value : [value])),
    npc_reply: text.optional(),
  }),
});

export const missionSchema = z.strictObject({
  schema_version: z.literal(1),
  id: slug,
  world: z.number().int().positive(),
  order: z.number().int().positive(),
  location: slug,
  npc: slug,
  title_he: text,
  icon: text,
  reward: z.strictObject({
    coins: z.number().int().nonnegative(),
    collectible: z.strictObject({ id: slug, icon: text, name_he: text }),
  }),
  turns: z.array(turnSchema).min(3).max(5),
});

export type Mission = z.output<typeof missionSchema>;
export type Turn = Mission['turns'][number];
export type AcceptRules = Turn['accept'];
