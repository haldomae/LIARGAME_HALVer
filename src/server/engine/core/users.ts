// 参加者：登録・表示名の変更・削除・パスワード・敗退/復活・途中退室
// 内部の識別子（id）は表示名・パスワードと分けて持つ。表示名を変えても、メダル・投票・取引の記録は id で残る
import type { UserCommand } from "../../../shared/commands";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { setCount } from "./medals";
import { canonicalPassword, generatePassword } from "./passwords";

/** 表示名の長さの上限 */
const MAX_NAME = 30;
/** id に使える文字（英数字・ハイフン・アンダースコア） */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

function cleanName(name: unknown): string {
  const n = typeof name === "string" ? name.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (!n) throw new GameError("表示名を入力してください");
  if (n.length > MAX_NAME) throw new GameError(`表示名は${MAX_NAME}文字以内にしてください`);
  return n;
}

/** 使われていない内部の id を作る（p001, p002, …） */
function nextId(state: RootState, taken: ReadonlySet<string>): UserId {
  for (let i = 1; ; i++) {
    const id = `p${String(i).padStart(3, "0")}`;
    if (!state.users[id] && !taken.has(id)) return id;
  }
}

function usedPasswords(state: RootState): Set<string> {
  return new Set(Object.values(state.auth.credentials).map((c) => canonicalPassword(c.password)));
}

/** パスワードを作り直す（ログインの版を上げるので、それまでのログイン状態は無効になる） */
function issuePassword(draft: RootState, id: UserId, used: Set<string>): void {
  const before = draft.auth.credentials[id];
  if (before) used.delete(canonicalPassword(before.password));
  const password = generatePassword(used);
  used.add(canonicalPassword(password));
  draft.auth.credentials[id] = { password, version: (before?.version ?? 0) + 1 };
}

function requireUser(state: RootState, userId: UserId) {
  const user = state.users[userId];
  if (!user) throw new GameError(`参加者「${userId}」は存在しません`);
  return user;
}

export function handleUserCommand(draft: RootState, actor: Actor, cmd: UserCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "user/create": {
      if (!Array.isArray(cmd.users) || cmd.users.length === 0) throw new GameError("登録する参加者がいません");
      // 表示名も、他の参加者と重複させない（画面では名前で人を見分けるため）
      const seenNames = new Set(Object.values(draft.users).map((u) => u.name));
      const seenIds = new Set<string>();
      const rows = cmd.users.map((u) => {
        const name = cleanName(u.name);
        if (seenNames.has(name)) throw new GameError(`表示名「${name}」はすでに使われています`);
        seenNames.add(name);
        const given = typeof u.id === "string" ? u.id.trim() : "";
        if (given && !ID_PATTERN.test(given)) throw new GameError(`ID「${given}」には英数字・ハイフン・アンダースコアだけを使ってください（32文字まで）`);
        if (given && (draft.users[given] || seenIds.has(given))) throw new GameError(`ID「${given}」はすでに使われています`);
        const id = given || nextId(draft, seenIds);
        seenIds.add(id);
        return { id, name };
      });
      const used = usedPasswords(draft);
      for (const { id, name } of rows) {
        draft.users[id] = { id, name, status: "active", eliminatedIn: null, left: false };
        draft.userOrder.push(id);
        setCount(draft, id, id, draft.medals.initialCount);
        issuePassword(draft, id, used);
      }
      return rows.length === 1 ? `参加者「${rows[0]!.name}」を登録（パスワードを発行）` : `参加者を ${rows.length} 人登録（パスワードを発行）`;
    }
    case "user/rename": {
      const user = requireUser(draft, cmd.userId);
      const name = cleanName(cmd.name);
      if (name === user.name) throw new GameError("今と同じ表示名です");
      if (Object.values(draft.users).some((u) => u.id !== user.id && u.name === name)) throw new GameError(`表示名「${name}」はすでに使われています`);
      const before = user.name;
      user.name = name;
      // 公開済みのランキングの名前もそろえる（順位は公開した時点のまま）
      for (const r of draft.medals.published?.entries ?? []) if (r.userId === user.id) r.name = name;
      return `表示名を「${before}」から「${name}」に変更`;
    }
    case "user/issuePassword": {
      const user = requireUser(draft, cmd.userId);
      issuePassword(draft, user.id, usedPasswords(draft));
      // パスワードそのものは操作ログに残さない
      return `${user.name} のパスワードを再発行（それまでのログインは無効）`;
    }
    case "user/issueMissingPasswords": {
      const used = usedPasswords(draft);
      const missing = draft.userOrder.filter((id) => !draft.auth.credentials[id]);
      if (missing.length === 0) throw new GameError("パスワードがない参加者はいません");
      for (const id of missing) issuePassword(draft, id, used);
      return `パスワードがない参加者 ${missing.length} 人にパスワードを発行`;
    }
    case "user/revokeSessions": {
      const user = requireUser(draft, cmd.userId);
      const cred = draft.auth.credentials[user.id];
      if (!cred) throw new GameError(`${user.name} にはパスワードがありません`);
      cred.version += 1;
      return `${user.name} のログイン状態を無効化（もう一度パスワードでログインが必要）`;
    }
    case "user/delete": {
      const user = requireUser(draft, cmd.userId);
      if (draft.final.frozen?.some((r) => r.id === cmd.userId)) {
        throw new GameError("最終集計の順位表に入っている人は削除できません。先に最終集計を取り消してください");
      }
      const name = user.name;
      delete draft.users[cmd.userId];
      delete draft.auth.credentials[cmd.userId];
      draft.userOrder = draft.userOrder.filter((id) => id !== cmd.userId);
      // 本人の保有分と、他の人が持っている本人のメダルを消す
      delete draft.medals.holdings[cmd.userId];
      // 公開済みのランキングからも消す（順位は公開した時点のまま）
      if (draft.medals.published) draft.medals.published.entries = draft.medals.published.entries.filter((r) => r.userId !== cmd.userId);
      for (const map of Object.values(draft.medals.holdings)) delete map[cmd.userId];
      return `参加者「${name}」（${cmd.userId}）を削除`;
    }
    case "user/setStatus": {
      const user = requireUser(draft, cmd.userId);
      if (cmd.status !== "active" && cmd.status !== "eliminated") throw new GameError("状態を読み取れませんでした");
      user.status = cmd.status;
      user.eliminatedIn = cmd.status === "eliminated" ? "manual" : null;
      return `${user.name} を${cmd.status === "active" ? "復活（勝ち残り）" : "敗退"}に変更`;
    }
    case "user/setLeft": {
      const user = requireUser(draft, cmd.userId);
      if (typeof cmd.left !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
      if (user.left === cmd.left) throw new GameError(`${user.name} はすでに${cmd.left ? "途中退室" : "在室"}になっています`);
      user.left = cmd.left;
      return cmd.left ? `${userName(draft, user.id)} を途中退室に設定（敗退にはしていません）` : `${userName(draft, user.id)} の途中退室を解除`;
    }
  }
}
