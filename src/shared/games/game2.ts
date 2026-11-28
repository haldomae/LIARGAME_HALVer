// ゲーム2：密輸ゲーム の共有型（コマンドと画面データ）
import type { UserId } from "../types";

export type Game2GroupNo = 0 | 1;
export type Game2AmountKind = "cash" | "smuggled"; // 所持金 / 密輸額
export type Game2Phase = "setup" | "playing" | "finished";

export type Game2Command =
  /** ゲーム1の勝者（有効なユーザー）を2グループに自動で振り分ける */
  | { type: "game2/autoAssign" }
  /** 1人のグループを手動で変更する（null で外す） */
  | { type: "game2/assign"; userId: UserId; group: Game2GroupNo | null }
  /** 金額を指定の値にする */
  | { type: "game2/setAmount"; group: Game2GroupNo; kind: Game2AmountKind; amount: number }
  /** 金額を増減する */
  | { type: "game2/addAmount"; group: Game2GroupNo; kind: Game2AmountKind; delta: number }
  /** 密輸成功：相手グループの所持金から amount を減らし、密輸したグループの密輸額に足す */
  | { type: "game2/smuggle"; group: Game2GroupNo; amount: number }
  | { type: "game2/setPhase"; phase: Game2Phase }
  /** 勝利グループを確定し、負けたグループを敗退にする */
  | { type: "game2/settle"; winner: Game2GroupNo };

export interface Game2Member {
  id: UserId;
  name: string;
}

/** 直近の密輸成功（演出用。no は成功のたびに1増える） */
export interface Game2SmuggleEvent {
  no: number;
  group: Game2GroupNo;
  groupName: string;
  amount: number;
}

export interface Game2GroupView {
  no: Game2GroupNo;
  name: string;
  cash: number;
  smuggled: number;
  members: Game2Member[];
}

/** プレイヤー画面用。金額は全員に見せてよい情報 */
export interface Game2PlayerView {
  screen: "game2";
  phase: Game2Phase;
  myGroup: Game2GroupNo | null;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
}

export interface Game2ScreenView {
  screen: "game2";
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
}

export interface Game2AdminView {
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
}
