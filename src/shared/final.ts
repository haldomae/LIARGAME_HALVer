// 最終結果（最終的な勝者）の共有型（コマンドと画面データ）
// 勝者は「有効なメダルを多く持っている人」から管理者が選んで確定する
import type { UserId } from "./types";

export type FinalCommand =
  /** 最終的な勝者をまるごと置き換える（追加・変更・取り消しもこれで行う。空にすると未確定に戻る） */
  { type: "final/setWinners"; userIds: UserId[] };

export interface FinalWinner {
  id: UserId;
  name: string;
  /** 持っている有効なメダルの合計 */
  validCount: number;
}

/** 勝者の候補（有効なメダルを1枚以上持っている人。多い順） */
export interface FinalCandidate extends FinalWinner {
  /** 順位（同数は同順位） */
  rank: number;
  active: boolean;
}

/** 有効なメダルの種類（持ち主が敗退していないメダル）と、全員が持っている枚数の合計 */
export interface ValidMedalType {
  ownerId: UserId;
  ownerName: string;
  total: number;
}

export interface FinalPlayerView {
  screen: "final";
  /** 確定した勝者（未確定なら空） */
  winners: FinalWinner[];
  amIWinner: boolean;
}

export interface FinalScreenView {
  screen: "final";
  winners: FinalWinner[];
}

export interface FinalAdminView {
  winners: FinalWinner[];
  candidates: FinalCandidate[];
  validMedalTypes: ValidMedalType[];
}
