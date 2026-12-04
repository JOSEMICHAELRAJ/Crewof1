// Pure trust-ladder constants, safe to import from client components
// (lib/trustLadder.ts imports Prisma, so the UI must not import it directly).

export const TRUST_DELTAS = {
  APPROVED_UNEDITED: 15,
  APPROVED_EDITED: 5,
  REJECTED: -10,
  OVERRIDDEN_AUTO_SEND: -25,
  POSITIVE_OUTCOME: 10,
} as const;

export const LEVEL_THRESHOLDS = {
  LEVEL_0_MAX: 39, // 0–39  → Level 0 (Observe only)
  LEVEL_1_MAX: 74, // 40–74 → Level 1 (Soft autonomy)
  // 75–100 → Level 2 (Full autonomy)
} as const;

export const STARTING_TRUST_SCORE = 20;
