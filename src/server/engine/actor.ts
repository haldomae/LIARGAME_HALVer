import type { UserId } from "../../shared/types";
import { GameError } from "./errors";

/**
 * コマンドを送ってきた相手
 * 管理者は全員同じ権限。operator は管理画面で入力した操作者の名前（操作ログに残す。権限には使わない）
 */
export type Actor = { role: "admin"; operator?: string } | { role: "player"; userId: UserId } | { role: "screen" };

/** 操作者の名前の長さの上限 */
export const MAX_OPERATOR_LENGTH = 20;

/** 操作者の名前を整える（前後の空白を除き、制御文字を消して、長すぎる分を切る）。空なら undefined */
export function normalizeOperator(name: string | null | undefined): string | undefined {
  const n = (name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_OPERATOR_LENGTH);
  return n || undefined;
}

export function requireAdmin(actor: Actor): void {
  if (actor.role !== "admin") throw new GameError("この操作は管理者のみ行えます");
}

/** プレイヤーであることを確認し、そのユーザーIDを返す */
export function requirePlayer(actor: Actor): UserId {
  if (actor.role !== "player") throw new GameError("この操作はプレイヤーのみ行えます");
  return actor.userId;
}

export function actorLabel(actor: Actor): string {
  return actor.role === "player" ? actor.userId : actor.role;
}

/**
 * 接続のキーが合っているか。キーが設定されていない（空）ときは、どんなキーでも通さない
 * 中継画面キー（SCREEN_KEY）が未設定なら、中継画面には管理キーでだけ入れる（これまでと同じ）
 */
export function keyMatches(expected: string | undefined, given: string | null): boolean {
  return !!expected && given === expected;
}
