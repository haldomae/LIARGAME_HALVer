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
}

/** 接続している相手の役割 */
/** spectator = 参加者の観戦モード（中継画面と同じ公開データだけを受け取る。操作はできない） */
export type Role = "player" | "admin" | "screen" | "spectator";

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
