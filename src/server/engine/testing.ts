// テスト用の補助関数
import type { Command } from "../../shared/commands";
import type { Actor } from "./actor";
import { Session } from "./session";

export const ADMIN: Actor = { role: "admin" };
export const player = (userId: string): Actor => ({ role: "player", userId });

/** ユーザーを作成済みのセッションを作る */
export function sessionWithUsers(ids: string[], initialCount = 10): Session {
  const s = new Session();
  s.dispatch(ADMIN, { type: "medal/setInitialCount", count: initialCount });
  s.dispatch(ADMIN, { type: "user/create", users: ids.map((id) => ({ id, name: `名前${id}`, loginId: `login-${id}` })) });
  return s;
}

export function run(s: Session, ...commands: Command[]): void {
  for (const c of commands) s.dispatch(ADMIN, c);
}
