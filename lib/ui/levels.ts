import { LEVEL_THRESHOLDS, STARTING_TRUST_SCORE, TRUST_DELTAS } from "@/lib/trustConstants";

export const STARTING_SCORE = STARTING_TRUST_SCORE;

export type Level = 0 | 1 | 2;

export interface LevelMeta {
  level: Level;
  short: string;
  label: string;
  blurb: string;
  min: number;
  max: number;
  /** Tailwind classes — colour always accompanies the text label, never replaces it. */
  dot: string;
  soft: string;
  bar: string;
  text: string;
}

export const LEVELS: LevelMeta[] = [
  {
    level: 0, short: "L0", label: "Observe only",
    blurb: "Every message is drafted for your approval.",
    min: 0, max: LEVEL_THRESHOLDS.LEVEL_0_MAX,
    dot: "bg-l0", soft: "bg-l0-soft", bar: "bg-l0", text: "text-l0",
  },
  {
    level: 1, short: "L1", label: "Soft autonomy",
    blurb: "Routine reminders send themselves. Negotiations wait for you.",
    min: LEVEL_THRESHOLDS.LEVEL_0_MAX + 1, max: LEVEL_THRESHOLDS.LEVEL_1_MAX,
    dot: "bg-l1", soft: "bg-l1-soft", bar: "bg-l1", text: "text-l1",
  },
  {
    level: 2, short: "L2", label: "Full autonomy",
    blurb: "Negotiates within your boundaries. Anything outside escalates.",
    min: LEVEL_THRESHOLDS.LEVEL_1_MAX + 1, max: 100,
    dot: "bg-l2", soft: "bg-l2-soft", bar: "bg-l2", text: "text-l2",
  },
];

export const levelMeta = (l: number): LevelMeta => LEVELS[Math.max(0, Math.min(2, l))];

export function scoreToLevel(score: number): Level {
  if (score <= LEVEL_THRESHOLDS.LEVEL_0_MAX) return 0;
  if (score <= LEVEL_THRESHOLDS.LEVEL_1_MAX) return 1;
  return 2;
}

/** Points needed to reach the next level, or null at the top. */
export function pointsToNext(score: number): { next: Level; points: number } | null {
  const lvl = scoreToLevel(score);
  if (lvl === 2) return null;
  const next = (lvl + 1) as Level;
  return { next, points: LEVELS[next].min - score };
}

export { TRUST_DELTAS, LEVEL_THRESHOLDS };
