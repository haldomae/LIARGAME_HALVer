// ユーザー：作成・削除・敗退/復活
import type { UserCommand } from "../../../shared/commands";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";
import { setCount } from "./medals";

export function handleUserCommand(draft: RootState, actor: Actor, cmd: UserCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "user/create": {
      if (cmd.users.length === 0) throw new GameError("作成するユーザーがありません");
      const seen = new Set<string>();
      for (const u of cmd.users) {
        const id = u.id.trim();
        if (!id) throw new GameError("IDが空のユーザーがあります");
        if (draft.users[id] || seen.has(id)) throw new GameError(`ID「${id}」はすでに使われています`);
        seen.add(id);
      }
      for (const u of cmd.users) {
        const id = u.id.trim();
        draft.users[id] = { id, name: u.name.trim() || id, status: "active", eliminatedIn: null };
        draft.userOrder.push(id);
        setCount(draft, id, id, draft.medals.initialCount);
      }
      return `ユーザーを ${cmd.users.length} 人作成`;
    }
    case "user/delete": {
      if (!draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      delete draft.users[cmd.userId];
      draft.userOrder = draft.userOrder.filter((id) => id !== cmd.userId);
      // 本人の保有分と、他の人が持っている本人のメダルを消す
      delete draft.medals.holdings[cmd.userId];
      for (const map of Object.values(draft.medals.holdings)) delete map[cmd.userId];
      return `ユーザー「${cmd.userId}」を削除`;
    }
    case "user/setStatus": {
      const user = draft.users[cmd.userId];
      if (!user) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      user.status = cmd.status;
      user.eliminatedIn = cmd.status === "eliminated" ? "manual" : null;
      return `${cmd.userId} を${cmd.status === "active" ? "復活" : "敗退"}に変更`;
    }
  }
}
