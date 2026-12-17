// クライアントとサーバーで共有する基本の型

export type UserId = string;

/** 管理者が切り替える「今の画面」。プレイヤーは常にこの画面を表示する */
export type ScreenId = "waiting" | "game1" | "game2" | "game3" | "final";

export type GameId = "game1" | "game2" | "game3";

/** active = 有効 / eliminated = 敗退（メダルが無効になる） */
export type UserStatus = "active" | "eliminated";

export interface User {
  id: UserId;
  name: string;
  status: UserStatus;
  /** どこで敗退したか。manual は管理者の手動操作 */
  eliminatedIn: GameId | "manual" | null;
  /**
   * 途中退室（運営が設定する。通信が切れただけでは変えない）。
   * 退室した人は自動の振り分け・少数決の投票の対象外。勝ち残りの扱い（敗退など）は運営が明示的に処理する
   */
  left: boolean;
}

/** 接続している相手の役割（参加者の観戦モード spectator は 2026-12-15 に廃止） */
export type Role = "player" | "admin" | "screen";

/** 管理者の操作ログ1件 */
export interface LogEntry {
  seq: number;
  at: number;
  actor: string;
  commandType: string;
  summary: string;
  /** 操作した管理者の名前（管理画面で入力したもの。古いログにはない） */
  operator?: string;
}
