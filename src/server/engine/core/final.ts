// 最終結果（TOP5）：ゲーム終了時の得点（有効メダル枚数制では有効なメダルの枚数）で順位を決める
// - 管理者が「最終集計」を押した時点の順位を固定する（その後のメダルの移動では変わらない）
// - 同点は同順位。表彰枠（5人）を超える同点は、運営の抽選の結果を管理者が入力する
// - 5位から1位に向けて、管理者の操作で1段階ずつ発表する。発表前の順位は参加者・中継画面に送らない
import { FINAL_AWARD_SLOTS, type FinalAdminView, type FinalCommand, type FinalPlayerView, type FinalRevealView, type FinalScreenView, type FinalStanding } from "../../../shared/final";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";
import { rankUsers, scoringMode } from "./scoring";

export interface FinalState {
  /** 敗退者を表彰の対象に含めるか（初期値：含める） */
  includeEliminated: boolean;
  /** 最終集計で固定した順位表（0点の人・対象外の人は含めない）。未集計なら null */
  frozen: FinalStanding[] | null;
  frozenAt: number | null;
  /** 表彰枠を超える同点のとき、抽選で表彰に決まった人 */
  tieBreak: UserId[] | null;
  /** 発表した段階の数（同順位はまとめて1段階） */
  revealed: number;
}

export function createFinalState(): FinalState {
  return { includeEliminated: true, frozen: null, frozenAt: null, tieBreak: null, revealed: 0 };
}

interface AwardInfo {
  awardees: FinalStanding[];
  tie: { candidates: FinalStanding[]; seats: number } | null;
}

/** 固定した順位表から、表彰する人と、抽選が必要な同点を求める */
function awardInfo(f: FinalState): AwardInfo {
  const list = f.frozen ?? [];
  if (list.length <= FINAL_AWARD_SLOTS) return { awardees: list, tie: null };
  const boundaryRank = list[FINAL_AWARD_SLOTS - 1]!.rank;
  const above = list.filter((r) => r.rank < boundaryRank);
  const group = list.filter((r) => r.rank === boundaryRank);
  const seats = FINAL_AWARD_SLOTS - above.length;
  if (group.length <= seats) return { awardees: [...above, ...group], tie: null };
  const chosen = new Set(f.tieBreak ?? []);
  return {
    awardees: f.tieBreak ? [...above, ...group.filter((r) => chosen.has(r.id))] : [],
    tie: { candidates: group, seats },
  };
}

/** 発表の段階（順位の低い順。同順位は1段階） */
function steps(awardees: FinalStanding[]): number[] {
  return [...new Set(awardees.map((r) => r.rank))].sort((a, b) => b - a);
}

function revealView(state: RootState): FinalRevealView {
  const f = state.final;
  const { awardees, tie } = awardInfo(f);
  const order = steps(awardees);
  const shownRanks = new Set(order.slice(0, f.revealed));
  const revealed = awardees.filter((r) => shownRanks.has(r.rank)).sort((a, b) => b.rank - a.rank);
  const unresolvedTie = tie !== null && f.tieBreak === null;
  return {
    frozen: f.frozen !== null,
    revealed,
    nextRank: f.frozen === null || unresolvedTie ? null : (order[f.revealed] ?? null),
    done: f.frozen !== null && !unresolvedTie && f.revealed >= order.length,
    scoring: scoringMode(state),
  };
}

export function handleFinalCommand(draft: RootState, actor: Actor, cmd: FinalCommand): string {
  requireAdmin(actor);
  const f = draft.final;
  switch (cmd.type) {
    case "final/setIncludeEliminated":
      if (typeof cmd.include !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
      if (f.frozen) throw new GameError("最終集計の後は変更できません。変更する場合は、先に集計を取り消してください");
      f.includeEliminated = cmd.include;
      return `最終表彰の対象を「${cmd.include ? "敗退者を含める" : "勝ち残りのみ"}」に設定`;
    case "final/freeze": {
      if (f.frozen) throw new GameError("すでに最終集計をしています。やり直す場合は、先に集計を取り消してください");
      f.frozen = rankUsers(draft, { includeEliminated: f.includeEliminated, minScore: 1 });
      f.frozenAt = Date.now();
      f.tieBreak = null;
      f.revealed = 0;
      const { tie } = awardInfo(f);
      return `最終集計：${f.frozen.length} 人の順位を固定${tie ? `（${tie.candidates[0]!.rank}位に ${tie.candidates.length} 人の同点。抽選で ${tie.seats} 人を決めてください）` : ""}`;
    }
    case "final/unfreeze":
      if (!f.frozen) throw new GameError("まだ最終集計をしていません");
      f.frozen = null;
      f.frozenAt = null;
      f.tieBreak = null;
      f.revealed = 0;
      return "最終集計を取り消し（発表もすべて取り消し）";
    case "final/setTieBreak": {
      const { tie } = awardInfo(f);
      if (!tie) throw new GameError("抽選が必要な同点はありません");
      if (f.revealed > 0) throw new GameError("発表を始めた後は変更できません。発表を最初からやり直してください");
      if (!Array.isArray(cmd.userIds)) throw new GameError("表彰する人を選んでください");
      const ids = new Set(cmd.userIds);
      if (ids.size !== tie.seats || ![...ids].every((id) => tie.candidates.some((c) => c.id === id))) {
        throw new GameError(`同点の ${tie.candidates.length} 人の中から、ちょうど ${tie.seats} 人を選んでください`);
      }
      f.tieBreak = tie.candidates.filter((c) => ids.has(c.id)).map((c) => c.id);
      return `同点の抽選結果を入力：${tie.candidates.filter((c) => ids.has(c.id)).map((c) => c.name).join("、")}`;
    }
    case "final/revealNext": {
      if (!f.frozen) throw new GameError("先に最終集計をしてください");
      const { awardees, tie } = awardInfo(f);
      if (tie && !f.tieBreak) throw new GameError("表彰枠を超える同点があります。先に抽選の結果を入力してください");
      const order = steps(awardees);
      if (order.length === 0) throw new GameError("表彰の対象者がいません（1点以上の人がいません）");
      if (f.revealed >= order.length) throw new GameError("すべての順位を発表済みです");
      const rank = order[f.revealed]!;
      f.revealed += 1;
      return `最終結果 ${rank}位を発表：${awardees.filter((r) => r.rank === rank).map((r) => r.name).join("、")}`;
    }
    case "final/revealReset":
      if (f.revealed === 0) throw new GameError("まだ発表していません");
      f.revealed = 0;
      return "最終結果の発表を最初からやり直し（すべて未発表に戻した）";
  }
}

export function finalPlayerView(state: RootState, userId: UserId): FinalPlayerView {
  const v = revealView(state);
  return { screen: "final", ...v, myAward: v.revealed.find((r) => r.id === userId) ?? null };
}

export function finalScreenView(state: RootState): FinalScreenView {
  return { screen: "final", ...revealView(state) };
}

export function finalAdminView(state: RootState): FinalAdminView {
  const f = state.final;
  const { awardees, tie } = awardInfo(f);
  const order = steps(awardees);
  return {
    includeEliminated: f.includeEliminated,
    scoring: scoringMode(state),
    preview: rankUsers(state, { includeEliminated: f.includeEliminated, minScore: 1 }),
    frozen: f.frozen,
    frozenAt: f.frozenAt,
    awardees,
    tie: tie ? { ...tie, resolved: f.tieBreak } : null,
    revealedSteps: f.revealed,
    totalSteps: order.length,
    nextRank: tie && !f.tieBreak ? null : (order[f.revealed] ?? null),
  };
}
