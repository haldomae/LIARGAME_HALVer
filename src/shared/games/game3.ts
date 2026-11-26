// ゲーム3：少数決 の共有型（コマンドと画面データ）
// TODO: docs/requirements.md の「ゲーム3」に沿って実装する。
//   追加予定のコマンド例：
//   - game3/setTotalTurns（ターン数） / game3/setOwner（オーナー選択）
//   - game3/submitQuestion（オーナーが質問を入力） / game3/answer（Yes/No投票。オーナーは不可）
//   - game3/close（締切） / game3/reveal（結果発表：多数派の有効ユーザーを敗退に。同数は無効）
import type { UserId } from "../types";

export type Game3Phase = "setup" | "question" | "voting" | "closed" | "result" | "finished";

export type Game3Command = { type: "game3/setPhase"; phase: Game3Phase };

export interface Game3PlayerView {
  screen: "game3";
  phase: Game3Phase;
  turn: number;
}

export interface Game3ScreenView {
  screen: "game3";
  phase: Game3Phase;
  turn: number;
}

export interface Game3AdminView {
  phase: Game3Phase;
  turn: number;
}

// 実装時に使う想定の型（参考）
export type Game3Answer = "yes" | "no";
export type Game3OwnerId = UserId | null;
