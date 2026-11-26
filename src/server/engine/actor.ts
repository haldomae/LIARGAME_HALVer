import type { UserId } from "../../shared/types";
import { GameError } from "./errors";

/** コマンドを送ってきた相手 */
export type Actor = { role: "admin" } | { role: "player"; userId: UserId } | { role: "screen" };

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
