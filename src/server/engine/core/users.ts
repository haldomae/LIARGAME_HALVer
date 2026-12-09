// ユーザー：作成・削除・敗退/復活
import type { UserCommand } from "../../../shared/commands";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { setCount } from "./medals";

export function handleUserCommand(draft: RootState, actor: Actor, cmd: UserCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "user/create": {
      if (cmd.users.length === 0) throw new GameError("作成するユーザーがありません");
      // ID も名前も、他のユーザーと重複させない（画面では名前で人を見分けるため）
      const seenIds = new Set<string>();
      const seenNames = new Set(Object.values(draft.users).map((u) => u.name));
      for (const u of cmd.users) {
        const id = u.id.trim();
        const name = u.name.trim() || id;
        if (!id) throw new GameError("IDが空のユーザーがあります");
        if (draft.users[id] || seenIds.has(id)) throw new GameError(`ID「${id}」はすでに使われています`);
        if (seenNames.has(name)) throw new GameError(`名前「${name}」はすでに使われています`);
        seenIds.add(id);
        seenNames.add(name);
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
      if (draft.final.frozen?.some((r) => r.id === cmd.userId)) {
        throw new GameError("最終集計の順位表に入っている人は削除できません。先に最終集計を取り消してください");
      }
      const name = userName(draft, cmd.userId);
      delete draft.users[cmd.userId];
      draft.userOrder = draft.userOrder.filter((id) => id !== cmd.userId);
      // 本人の保有分と、他の人が持っている本人のメダルを消す
      delete draft.medals.holdings[cmd.userId];
      delete draft.missions.assignments[cmd.userId];
      delete draft.missions.achievements[cmd.userId];
      // 公開済みのランキングからも消す（順位は公開した時点のまま）
      if (draft.medals.published) draft.medals.published.entries = draft.medals.published.entries.filter((r) => r.userId !== cmd.userId);
      for (const map of Object.values(draft.medals.holdings)) delete map[cmd.userId];
      return `ユーザー「${name}」（${cmd.userId}）を削除`;
    }
    case "user/setStatus": {
      const user = draft.users[cmd.userId];
      if (!user) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      user.status = cmd.status;
      user.eliminatedIn = cmd.status === "eliminated" ? "manual" : null;
      return `${user.name} を${cmd.status === "active" ? "復活" : "敗退"}に変更`;
    }
  }
}
