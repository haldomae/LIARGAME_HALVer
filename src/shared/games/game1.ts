// ゲーム1：英雄ゲーム の共有型（コマンドと画面データ）
// TODO: docs/requirements.md の「ゲーム1」に沿って実装する。
//   追加予定のコマンド例：
//   - game1/autoAssignRooms（3部屋へ自動振り分け） / game1/assignRoom（手動変更）
//   - game1/regroupByVotes（部屋内の得票順で再編成）
//   - game1/setBallots（人ごとの配布票数） / game1/vote（プレイヤーの投票。締切まで変更可）
//   - game1/adjustVotes（得票の直接操作） / game1/settle（勝者の確定 → 敗者を敗退に）
import type { UserId } from "../types";

export type Game1Phase = "setup" | "voting" | "result" | "finished";

export type Game1Command = { type: "game1/setPhase"; phase: Game1Phase };

export interface Game1PlayerView {
  screen: "game1";
  phase: Game1Phase;
  turn: number;
}

export interface Game1ScreenView {
  screen: "game1";
  phase: Game1Phase;
  turn: number;
}

export interface Game1AdminView {
  phase: Game1Phase;
  turn: number;
}

// 実装時に使う想定の型（参考）
export type Game1RoomNo = 0 | 1 | 2;
export type Game1VoteMap = Record<UserId, number>; // 投票先ID → 票数
