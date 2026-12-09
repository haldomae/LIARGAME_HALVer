// クライアントとサーバーで共有する基本の型

export type UserId = string;

/** 管理者が切り替える「今の画面」。プレイヤーは常にこの画面を表示する */
export type ScreenId = "waiting" | "game1" | "game2" | "game3" | "final";

export type GameId = "game1" | "game2" | "game3";

/**
 * プロフィール画像
 * - seed：自動生成のアバターの番号（ユーザーごとに重複しない。作成時にサーバーが付ける）
 * - photo：管理者が設定した画像の番号（推測できない文字列。/avatar/<photo> で取得する）。未設定なら null
 */
export interface AvatarRef {
  seed: number;
  photo: string | null;
}

/** active = 有効 / eliminated = 敗退（メダルが無効になる） */
export type UserStatus = "active" | "eliminated";

export interface User {
  id: UserId;
  name: string;
  status: UserStatus;
  /** どこで敗退したか。manual は管理者の手動操作 */
  eliminatedIn: GameId | "manual" | null;
  avatar: AvatarRef;
}

/** 接続している相手の役割 */
export type Role = "player" | "admin" | "screen";

/** 管理者の操作ログ1件 */
export interface LogEntry {
  seq: number;
  at: number;
  actor: string;
  commandType: string;
  summary: string;
}
