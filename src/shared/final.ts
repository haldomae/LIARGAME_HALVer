// 最終結果（TOP5）の共有型（コマンドと画面データ）
// 順位はゲーム終了時に持っている有効なメダルの枚数（ポイント制のときは得点）で決める。
// 勝ち残ったゲームやターンによる優先はしない。0点の人は表彰の対象外。
// 管理者が「最終集計」で順位を固定し、5位から1位に向けて1つずつ発表する。発表前の順位は参加者・中継画面に送らない
import type { UserId } from "./types";

/** 表彰する人数 */
export const FINAL_AWARD_SLOTS = 5;

export type FinalCommand =
  /** 敗退者を表彰の対象に含めるか（最終集計の前だけ変更できる） */
  | { type: "final/setIncludeEliminated"; include: boolean }
  /** 最終集計：今の得点で順位を固定する */
  | { type: "final/freeze" }
  /** 最終集計を取り消す（発表もすべて取り消す） */
  | { type: "final/unfreeze" }
  /**
   * 表彰枠を超える同点のとき、運営の抽選で表彰する人を決めて入力する
   * userIds：境界の同点の人の中から、表彰する人（ちょうど残りの枠の人数）
   */
  | { type: "final/setTieBreak"; userIds: UserId[] }
  /** 次の順位を発表する（5位から1位に向けて。同順位の人は一緒に発表する） */
  | { type: "final/revealNext" }
  /** 発表を最初からやり直す（すべて未発表に戻す。順位の固定はそのまま） */
  | { type: "final/revealReset" };

/** 順位表の1行 */
export interface FinalStanding {
  id: UserId;
  name: string;
  /** 順位（同点は同順位） */
  rank: number;
  /** 得点（有効メダル枚数制では有効なメダルの枚数） */
  score: number;
  /** 持っている有効なメダルの枚数 */
  validCount: number;
  /** 最終集計の時点で勝ち残っていたか */
  active: boolean;
}

/** 発表の進み具合（参加者・中継画面に送ってよい情報だけ） */
export interface FinalRevealView {
  /** 最終集計で順位を固定したか */
  frozen: boolean;
  /** 発表済みの表彰者（順位の低い順＝発表した順） */
  revealed: FinalStanding[];
  /** 次に発表する順位（すべて発表済み・未集計なら null） */
  nextRank: number | null;
  /** すべて発表したか */
  done: boolean;
  /** 集計方式（表示の単位を変えるため） */
  scoring: "count" | "points";
}

export interface FinalPlayerView extends FinalRevealView {
  screen: "final";
  /** 自分が表彰されたとき、その行（発表済みのときだけ） */
  myAward: FinalStanding | null;
}

export interface FinalScreenView extends FinalRevealView {
  screen: "final";
}

export interface FinalAdminView {
  includeEliminated: boolean;
  scoring: "count" | "points";
  /** 今の得点での順位（0点の人・対象外の人は除く。集計前の確認用） */
  preview: FinalStanding[];
  /** 固定した順位表（未集計なら null） */
  frozen: FinalStanding[] | null;
  frozenAt: number | null;
  /** 表彰する人（固定後。同点で枠を超える場合は、抽選の入力が済むまで空） */
  awardees: FinalStanding[];
  /** 表彰枠を超える同点（抽選が必要な人）。不要なら null */
  tie: { candidates: FinalStanding[]; seats: number; resolved: UserId[] | null } | null;
  /** 発表した段階の数 / 全部の段階の数（同順位はまとめて1段階） */
  revealedSteps: number;
  totalSteps: number;
  /** 次に発表する順位 */
  nextRank: number | null;
}
