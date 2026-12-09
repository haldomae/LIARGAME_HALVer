// 最終結果（最終的な勝者）の共有型（コマンドと画面データ）
// 勝者は「有効なメダルを多く持っている人」から管理者が選んで確定する
import type { AvatarRef, UserId } from "./types";

/**
 * 勝者の確定と発表は別の操作。確定しただけでは、参加者・投影用画面に勝者を送らない。
 * 発表した後は勝者を変更できない（変更するときは「発表を取り消す」）
 */
export type FinalCommand =
  /** 最終的な勝者をまるごと置き換える（追加・変更・取り消しもこれで行う。空にすると未確定に戻る）。発表前だけ */
  | { type: "final/setWinners"; userIds: UserId[] }
  /** 確定した勝者を発表する（プレイヤーの画面が「最終結果」のとき、全員に一斉に表示される） */
  | { type: "final/announce" }
  /** 発表を取り消す（参加者・投影用画面から勝者を消し、「まもなく発表します」に戻す） */
  | { type: "final/cancelAnnounce" };

export interface FinalWinner {
  id: UserId;
  name: string;
  /** 持っている有効なメダルの合計 */
  validCount: number;
  avatar: AvatarRef;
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
  /** 発表した勝者（発表前は、確定していても空） */
  winners: FinalWinner[];
  amIWinner: boolean;
}

export interface FinalScreenView {
  screen: "final";
  /** 発表した勝者（発表前は、確定していても空） */
  winners: FinalWinner[];
}

export interface FinalAdminView {
  /** 確定した勝者（発表前を含む） */
  winners: FinalWinner[];
  /** 勝者を発表したか */
  announced: boolean;
  candidates: FinalCandidate[];
  validMedalTypes: ValidMedalType[];
}
