// 最終結果：今のメダルの状況から勝者の候補を出し、管理者が最終的な勝者を確定する
// 勝者は、管理者が発表した後に「最終結果」の画面に切り替えているときだけ、プレイヤーと投影用画面に送る
import type { FinalAdminView, FinalCandidate, FinalCommand, FinalPlayerView, FinalScreenView, FinalWinner, ValidMedalType } from "../../../shared/final";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { avatarOf, userName, type RootState } from "../state";
import { isMedalValid, validMedalCount } from "./medals";

export interface FinalState {
  /** 管理者が確定した最終的な勝者（未確定なら空） */
  winners: UserId[];
  /** 勝者を発表したか。発表するまで、勝者は参加者・投影用画面に送らない */
  announced: boolean;
}

export function createFinalState(): FinalState {
  return { winners: [], announced: false };
}

function winnerViews(state: RootState): FinalWinner[] {
  return state.final.winners
    .filter((id) => state.users[id])
    .map((id) => ({ id, name: userName(state, id), validCount: validMedalCount(state, id), avatar: avatarOf(state, id) }));
}

/** 参加者・投影用画面に見せてよい勝者（発表前は空） */
function announcedWinnerViews(state: RootState): FinalWinner[] {
  return state.final.announced ? winnerViews(state) : [];
}

/** 有効なメダルを1枚以上持っている人を、多い順に並べる（同数は同順位） */
export function finalCandidates(state: RootState): FinalCandidate[] {
  const rows = state.userOrder
    .map((id) => ({
      id,
      name: userName(state, id),
      validCount: validMedalCount(state, id),
      active: state.users[id]?.status === "active",
      avatar: avatarOf(state, id),
    }))
    .filter((r) => r.validCount > 0)
    .sort((a, b) => b.validCount - a.validCount);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.validCount === r.validCount) + 1 }));
}

/** 有効なメダルの種類ごとの、全員が持っている枚数の合計（1枚も残っていない種類は除く） */
export function validMedalTypes(state: RootState): ValidMedalType[] {
  return state.userOrder
    .filter((owner) => isMedalValid(state, owner))
    .map((owner) => ({
      ownerId: owner,
      ownerName: userName(state, owner),
      total: Object.values(state.medals.holdings).reduce((sum, map) => sum + (map[owner] ?? 0), 0),
    }))
    .filter((t) => t.total > 0)
    .sort((a, b) => b.total - a.total);
}

export function handleFinalCommand(draft: RootState, actor: Actor, cmd: FinalCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "final/setWinners": {
      if (!Array.isArray(cmd.userIds)) throw new GameError("勝者を指定してください");
      if (draft.final.announced) throw new GameError("勝者はすでに発表済みです。変更する場合は、先に発表を取り消してください");
      for (const id of cmd.userIds) {
        if (!draft.users[id]) throw new GameError(`ユーザー「${id}」は存在しません`);
      }
      const set = new Set(cmd.userIds);
      // 表示順は作成順にそろえる
      draft.final.winners = draft.userOrder.filter((id) => set.has(id));
      return draft.final.winners.length === 0
        ? "最終的な勝者を未確定に戻した"
        : `最終的な勝者を確定（未発表）：${draft.final.winners.map((id) => userName(draft, id)).join("、")}`;
    }
    case "final/announce":
      if (draft.final.winners.length === 0) throw new GameError("先に勝者を確定してください");
      if (draft.final.announced) throw new GameError("勝者はすでに発表済みです");
      draft.final.announced = true;
      return `最終的な勝者を発表：${draft.final.winners.map((id) => userName(draft, id)).join("、")}`;
    case "final/cancelAnnounce":
      if (!draft.final.announced) throw new GameError("勝者はまだ発表していません");
      draft.final.announced = false;
      return "最終的な勝者の発表を取り消し";
  }
}

export function finalPlayerView(state: RootState, userId: UserId): FinalPlayerView {
  return { screen: "final", winners: announcedWinnerViews(state), amIWinner: state.final.announced && state.final.winners.includes(userId) };
}

export function finalScreenView(state: RootState): FinalScreenView {
  return { screen: "final", winners: announcedWinnerViews(state) };
}

export function finalAdminView(state: RootState): FinalAdminView {
  return { winners: winnerViews(state), announced: state.final.announced, candidates: finalCandidates(state), validMedalTypes: validMedalTypes(state) };
}
