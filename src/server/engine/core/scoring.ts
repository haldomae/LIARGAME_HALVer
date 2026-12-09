// 最終順位の得点。有効メダル枚数制（初期値）では、持っている有効なメダルの枚数がそのまま得点になる
// （ポイント制・交換ボーナス・ミッション報酬は、設定で有効にしたときだけここで足す）
import type { UserId } from "../../../shared/types";
import type { RootState } from "../state";
import { validMedalCount } from "./medals";

export type ScoringMode = "count" | "points";

export function scoringMode(_state: RootState): ScoringMode {
  return "count";
}

/** 1人の得点 */
export function scoreOf(state: RootState, userId: UserId): number {
  return validMedalCount(state, userId);
}

export interface RankedRow {
  id: UserId;
  name: string;
  rank: number;
  score: number;
  validCount: number;
  active: boolean;
}

/**
 * 得点の多い順に並べる（同点は同順位。同点の中は作成順）
 * minScore より低い人と、includeEliminated が false のときの敗退者は除く
 */
export function rankUsers(state: RootState, opts: { includeEliminated: boolean; minScore?: number }): RankedRow[] {
  const rows = state.userOrder
    .filter((id) => state.users[id])
    .map((id) => ({
      id,
      name: state.users[id]!.name,
      score: scoreOf(state, id),
      validCount: validMedalCount(state, id),
      active: state.users[id]!.status === "active",
    }))
    .filter((r) => r.score >= (opts.minScore ?? Number.NEGATIVE_INFINITY) && (opts.includeEliminated || r.active))
    .sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.score === r.score) + 1 }));
}
