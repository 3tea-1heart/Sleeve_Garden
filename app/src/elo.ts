export type Pick = "left" | "right" | "skip";

export const ELO_INIT = 1500;
export const ELO_K = 32;

/** Win probability of `a` over `b` under Elo. */
export function expected(a: number, b: number): number {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

/** Apply one non-skip judgment to a mutable rating map (raw records are kept
 * separately; ratings are always derived by replay). */
export function apply(
  ratings: Map<string, number>,
  left: string,
  right: string,
  pick: "left" | "right",
): void {
  const ra = ratings.get(left) ?? ELO_INIT;
  const rb = ratings.get(right) ?? ELO_INIT;
  const ea = expected(ra, rb);
  const score = pick === "left" ? 1 : 0;
  ratings.set(left, Math.round(ra + ELO_K * (score - ea)));
  ratings.set(right, Math.round(rb + ELO_K * (1 - score - (1 - ea))));
}

export interface Judgment {
  id: string;
  left: string;
  right: string;
  pick: Pick;
  at: string;
}

/** Replay every non-skip judgment into a rating table, sorted high to low. */
export function rankings(judgments: Judgment[]): [string, number][] {
  const ratings = new Map<string, number>();
  for (const j of [...judgments].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
    if (j.pick !== "skip") apply(ratings, j.left, j.right, j.pick);
  }
  return [...ratings.entries()].sort((a, b) => b[1] - a[1]);
}
