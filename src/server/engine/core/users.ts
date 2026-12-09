// ユーザー：作成・削除・敗退/復活
import type { UserCommand } from "../../../shared/commands";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { setCount } from "./medals";

/** 画像の番号の形式（推測できない32桁の16進数） */
export const PHOTO_ID = /^[0-9a-f]{32}$/;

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
        draft.users[id] = { id, name: u.name.trim() || id, status: "active", eliminatedIn: null, avatar: { seed: draft.nextAvatarSeed++, photo: null } };
        draft.userOrder.push(id);
        setCount(draft, id, id, draft.medals.initialCount);
      }
      return `ユーザーを ${cmd.users.length} 人作成`;
    }
    case "user/delete": {
      if (!draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      const name = userName(draft, cmd.userId);
      delete draft.users[cmd.userId];
      draft.userOrder = draft.userOrder.filter((id) => id !== cmd.userId);
      // 本人の保有分と、他の人が持っている本人のメダルを消す
      delete draft.medals.holdings[cmd.userId];
      for (const map of Object.values(draft.medals.holdings)) delete map[cmd.userId];
      draft.final.winners = draft.final.winners.filter((id) => id !== cmd.userId);
      if (draft.final.winners.length === 0) draft.final.announced = false;
      return `ユーザー「${name}」（${cmd.userId}）を削除`;
    }
    case "user/setPhoto": {
      // 画像の本体は Durable Object がアップロードを受け取って保存する。ここでは番号の付け替えだけを行う
      const user = draft.users[cmd.userId];
      if (!user) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      if (cmd.photo !== null && !PHOTO_ID.test(cmd.photo)) throw new GameError("画像の指定が正しくありません");
      user.avatar = { ...user.avatar, photo: cmd.photo };
      return cmd.photo ? `${user.name} のプロフィール画像を設定` : `${user.name} のプロフィール画像を削除（自動生成のアバターに戻す）`;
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
