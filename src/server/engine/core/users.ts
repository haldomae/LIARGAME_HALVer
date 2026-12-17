// 参加者：登録・表示名の変更・削除・ログインに使う ID・敗退/復活・途中退室
// 内部の識別子（id）は、表示名・ログインに使う ID と分けて持つ（画面には出さない）。
// 表示名を変えても、メダル・投票・取引の記録は id で残る。ログインに使う ID は運営が決め、本人以外には見せない
import type { UserCommand } from "../../../shared/commands";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { setCount } from "./medals";
import { canonicalPassword } from "./passwords";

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

/** ログインに使う ID の文字数 */
const LOGIN_ID_MIN = 4;
const LOGIN_ID_MAX = 40;

/**
 * ログインに使う ID を確かめて、比べるための形を返す。
 * 照合では大文字・小文字、全角・半角、記号・空白を区別しないので、その形で重複を確かめる
 */
function checkLoginId(state: RootState, raw: unknown, self: UserId | null, taken: Set<string>): string {
  const loginId = typeof raw === "string" ? raw.normalize("NFKC").trim() : "";
  if (!loginId) throw new GameError("ID を入力してください");
  if (loginId.length > LOGIN_ID_MAX) throw new GameError(`ID は${LOGIN_ID_MAX}文字以内にしてください`);
  const c = canonicalPassword(loginId);
  if (c.length < LOGIN_ID_MIN) throw new GameError(`ID は英数字を${LOGIN_ID_MIN}文字以上にしてください（推測されにくいものにしてください）`);
  const dup = Object.entries(state.auth.credentials).some(([id, cred]) => id !== self && canonicalPassword(cred.password) === c);
  if (dup || taken.has(c)) throw new GameError("その ID はほかの参加者が使っています（大文字・小文字や記号の違いは同じ ID とみなします）");
  taken.add(c);
  return loginId;
}

/** ログインに使う ID を設定する（版を上げるので、それまでのログイン状態は無効になる） */
function setLoginId(draft: RootState, id: UserId, loginId: string): void {
  const before = draft.auth.credentials[id];
  draft.auth.credentials[id] = { password: loginId, version: (before?.version ?? 0) + 1 };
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
      const seenLogins = new Set<string>();
      const rows = cmd.users.map((u) => {
        const name = cleanName(u.name);
        if (seenNames.has(name)) throw new GameError(`表示名「${name}」はすでに使われています`);
        seenNames.add(name);
        const given = typeof u.id === "string" ? u.id.trim() : "";
        if (given && !ID_PATTERN.test(given)) throw new GameError(`ID「${given}」には英数字・ハイフン・アンダースコアだけを使ってください（32文字まで）`);
        if (given && (draft.users[given] || seenIds.has(given))) throw new GameError(`ID「${given}」はすでに使われています`);
        const id = given || nextId(draft, seenIds);
        seenIds.add(id);
        const loginId = u.loginId === undefined ? null : checkLoginId(draft, u.loginId, null, seenLogins);
        return { id, name, loginId };
      });
      for (const { id, name, loginId } of rows) {
        draft.users[id] = { id, name, status: "active", eliminatedIn: null, left: false };
        draft.userOrder.push(id);
        setCount(draft, id, id, draft.medals.initialCount);
        if (loginId) setLoginId(draft, id, loginId);
      }
      // ログインに使う ID は操作ログに残さない
      return rows.length === 1 ? `参加者「${rows[0]!.name}」を登録` : `参加者を ${rows.length} 人登録`;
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
    case "user/import": {
      if (!Array.isArray(cmd.rows) || cmd.rows.length === 0) throw new GameError("追加する行がありません");
      if (cmd.rows.length > 500) throw new GameError("一度に追加できるのは500行までです");
      const byName = new Map(Object.values(draft.users).map((u) => [u.name, u.id]));
      const seenNames = new Set<string>();
      // ID の重複は、この一覧で ID を変える人の今の ID を除いて確かめる
      const changing = new Set(cmd.rows.map((r) => byName.get(typeof r?.name === "string" ? r.name.trim() : "")).filter((x): x is UserId => !!x));
      const others = Object.fromEntries(Object.entries(draft.auth.credentials).filter(([id]) => !changing.has(id)));
      const seenLogins = new Set(Object.values(others).map((c) => canonicalPassword(c.password)));
      const plan = cmd.rows.map((r, i) => {
        const at = `${i + 1}行目：`;
        let name: string;
        try {
          name = cleanName(r?.name);
        } catch (e) {
          throw new GameError(at + (e as Error).message);
        }
        if (seenNames.has(name)) throw new GameError(`${at}表示名「${name}」が一覧の中で重複しています`);
        seenNames.add(name);
        let loginId: string;
        try {
          loginId = checkLoginId({ ...draft, auth: { credentials: {} } } as RootState, r?.loginId, null, seenLogins);
        } catch (e) {
          throw new GameError(at + (e as Error).message.replace("ほかの参加者が使っています", "ほかの参加者（またはこの一覧の別の行）が使っています"));
        }
        return { name, loginId, existing: byName.get(name) ?? null };
      });
      let created = 0;
      let updated = 0;
      for (const p of plan) {
        if (p.existing) {
          if (draft.auth.credentials[p.existing]?.password !== p.loginId) {
            setLoginId(draft, p.existing, p.loginId);
            updated++;
          }
          continue;
        }
        const id = nextId(draft, new Set());
        draft.users[id] = { id, name: p.name, status: "active", eliminatedIn: null, left: false };
        draft.userOrder.push(id);
        setCount(draft, id, id, draft.medals.initialCount);
        setLoginId(draft, id, p.loginId);
        created++;
      }
      // ID は操作ログに残さない
      return `まとめて追加：新しく ${created} 人を登録・${updated} 人の ID を設定（変更なし ${plan.length - created - updated} 人）`;
    }
    case "user/setLoginId": {
      const user = requireUser(draft, cmd.userId);
      const loginId = checkLoginId(draft, cmd.loginId, user.id, new Set());
      if (draft.auth.credentials[user.id]?.password === loginId) throw new GameError("今と同じ ID です");
      const had = !!draft.auth.credentials[user.id];
      setLoginId(draft, user.id, loginId);
      // ID そのものは操作ログに残さない
      return had ? `${user.name} のログイン ID を変更（それまでのログインは無効）` : `${user.name} のログイン ID を設定`;
    }
    case "user/revokeSessions": {
      const user = requireUser(draft, cmd.userId);
      const cred = draft.auth.credentials[user.id];
      if (!cred) throw new GameError(`${user.name} にはログイン ID が設定されていません`);
      cred.version += 1;
      return `${user.name} のログイン状態を無効化（もう一度 ID でログインが必要）`;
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
