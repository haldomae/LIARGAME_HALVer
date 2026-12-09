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
  /** 密輸成功：相手グループの所持金から amount を減らし、密輸したグループの密輸額に足す（対戦の記録には残らない直接操作） */
  | { type: "game2/smuggle"; group: Game2GroupNo; amount: number }
  /** ルールを設定する（初期資金・1回の密輸の上限・通常戦の対戦数）。金額は円単位 */
  | { type: "game2/setRules"; initialCash: number; maxSmuggle: number; regularBattles: number }
  /** 両グループの所持金を初期資金に戻し、密輸額を0にする（対戦の記録も消す） */
  | { type: "game2/resetCash" }
  /**
   * 1回の対戦の結果を記録する。attacker は密輸した側
   * - smuggled（密輸成功）：既存の計算どおり、相手の所持金から amount を減らし、密輸した側の密輸額に足す
   * - caught（検査成功）：お金は動かさず、記録と演出だけ
   */
  | { type: "game2/recordBattle"; attacker: Game2GroupNo; result: Game2BattleResult; amount: number }
  | { type: "game2/setPhase"; phase: Game2Phase }
  /** 勝利グループを確定し、負けたグループを敗退にする */
  | { type: "game2/settle"; winner: Game2GroupNo };

export interface Game2Member {
  id: UserId;
  name: string;
}

/** 対戦の結果。smuggled = 密輸成功 / caught = 検査成功 */
export type Game2BattleResult = "smuggled" | "caught";

/**
 * 直近の出来事（演出用。no は記録のたびに1増える）
 * kind が caught のときは検査成功（group は密輸した側。検査したのは相手グループ）。古いデータには kind がない（＝密輸成功）
 */
export interface Game2SmuggleEvent {
  no: number;
  group: Game2GroupNo;
  groupName: string;
  amount: number;
  kind?: Game2BattleResult;
}

/** 1回の対戦の記録（結果が出た後に運営が入力するので、全員に見せてよい） */
export interface Game2Battle {
  /** 第何戦か（1から） */
  no: number;
  attacker: Game2GroupNo;
  result: Game2BattleResult;
  /** 密輸成功のときの金額（検査成功のときは 0） */
  amount: number;
  /** 通常戦の対戦数を超えた延長戦か */
  extra: boolean;
}

/** 対戦の進み具合（全員に見せてよい） */
export interface Game2BattleProgress {
  /** 通常戦の対戦数（両チーム合計） */
  regularBattles: number;
  /** 1回の密輸の上限（円） */
  maxSmuggle: number;
  /** 記録した対戦数（両チーム合計） */
  total: number;
  /** グループごとの密輸した回数 */
  counts: [number, number];
  /** 延長戦に入っているか */
  extra: boolean;
  /** 直近の対戦（新しい順。最大30件） */
  recent: Game2Battle[];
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
  battles: Game2BattleProgress;
}

export interface Game2ScreenView {
  screen: "game2";
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  battles: Game2BattleProgress;
}

export interface Game2AdminView {
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  battles: Game2BattleProgress;
  /** 初期資金（円） */
  initialCash: number;
}
