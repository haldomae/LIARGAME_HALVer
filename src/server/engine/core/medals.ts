// メダル：保有枚数の操作と、有効・無効の判定
import type { MedalCommand } from "../../../shared/commands";
import type { UserId } from "../../../shared/types";
import type { MedalEntry } from "../../../shared/views";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { rankUsers } from "./scoring";

export function getCount(state: RootState, holder: UserId, owner: UserId): number {
  return state.medals.holdings[holder]?.[owner] ?? 0;
}

/** 保有枚数を書き換える。0枚になった種類は消す */
export function setCount(draft: RootState, holder: UserId, owner: UserId, count: number): void {
  const map = (draft.medals.holdings[holder] ??= {});
  if (count <= 0) delete map[owner];
  else map[owner] = count;
}

/** メダルが有効か = そのメダルの持ち主が敗退していないか（誰が持っていても同じ） */
export function isMedalValid(state: RootState, owner: UserId): boolean {
  return state.users[owner]?.status === "active";
}

/** 保有メダルの一覧。有効なメダルが先、その中で枚数の多い順（同数なら作成順） */
export function medalEntries(state: RootState, holder: UserId): MedalEntry[] {
  const map = state.medals.holdings[holder] ?? {};
  return state.userOrder
    .filter((owner) => (map[owner] ?? 0) > 0)
    .map((owner) => ({
      ownerId: owner,
      ownerName: userName(state, owner),
      count: map[owner] ?? 0,
      valid: isMedalValid(state, owner),
    }))
    .sort((a, b) => Number(b.valid) - Number(a.valid) || b.count - a.count);
}

export function validMedalCount(state: RootState, holder: UserId): number {
  return medalEntries(state, holder)
    .filter((m) => m.valid)
    .reduce((sum, m) => sum + m.count, 0);
}


function assertUser(state: RootState, userId: UserId): void {
  if (!state.users[userId]) throw new GameError(`ユーザー「${userId}」は存在しません`);
}

function assertCount(count: number): void {
  if (!Number.isInteger(count) || count < 0) throw new GameError("枚数は0以上の整数で指定してください");
}

function move(draft: RootState, from: UserId, to: UserId, owner: UserId, count: number): void {
  assertUser(draft, from);
  assertUser(draft, to);
  assertUser(draft, owner);
  assertCount(count);
  if (count === 0) throw new GameError("1枚以上を指定してください");
  if (from === to) throw new GameError("同じユーザーの間では移動できません");
  const have = getCount(draft, from, owner);
  if (have < count) throw new GameError(`${userName(draft, from)} は ${userName(draft, owner)} のメダルを ${have} 枚しか持っていません`);
  setCount(draft, from, owner, have - count);
  setCount(draft, to, owner, getCount(draft, to, owner) + count);
}

export function handleMedalCommand(draft: RootState, actor: Actor, cmd: MedalCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "medal/setInitialCount":
      assertCount(cmd.count);
      draft.medals.initialCount = cmd.count;
      return `初期枚数を ${cmd.count} 枚に設定`;
    case "medal/resetAll":
      draft.medals.holdings = {};
      for (const id of draft.userOrder) setCount(draft, id, id, draft.medals.initialCount);
      return `全員のメダルを初期状態（${draft.medals.initialCount}枚）に戻した`;
    case "medal/transfer": {
      move(draft, cmd.from, cmd.to, cmd.owner, cmd.count);
      const n = (id: UserId) => userName(draft, id);
      return `${n(cmd.from)} → ${n(cmd.to)}：${n(cmd.owner)}のメダル ${cmd.count}枚`;
    }
    case "medal/exchange": {
      move(draft, cmd.a, cmd.b, cmd.aGives.owner, cmd.aGives.count);
      move(draft, cmd.b, cmd.a, cmd.bGives.owner, cmd.bGives.count);
      const n = (id: UserId) => userName(draft, id);
      return `交換 ${n(cmd.a)}（${n(cmd.aGives.owner)}×${cmd.aGives.count}）⇔ ${n(cmd.b)}（${n(cmd.bGives.owner)}×${cmd.bGives.count}）`;
    }
    case "medal/publishRanking": {
      // 公開した時点の順位を保存する。その後のメダルの移動（秘密取引など）は、次に公開するまで中継画面に出ない
      const rows = rankUsers(draft, { includeEliminated: draft.final.includeEliminated, minScore: 1 });
      draft.medals.published = {
        at: Date.now(),
        entries: rows.map((r) => ({ userId: r.id, name: r.name, rank: r.rank, validCount: r.validCount, score: r.score })),
      };
      return `メダルランキングを公開（${rows.length} 人）`;
    }
    case "medal/unpublishRanking":
      if (!draft.medals.published) throw new GameError("ランキングは公開していません");
      draft.medals.published = null;
      return "メダルランキングを非公開に戻した";
    case "medal/set":
      assertUser(draft, cmd.holder);
      assertUser(draft, cmd.owner);
      assertCount(cmd.count);
      setCount(draft, cmd.holder, cmd.owner, cmd.count);
      return `${userName(draft, cmd.holder)} が持つ ${userName(draft, cmd.owner)}のメダルを ${cmd.count}枚に変更`;
  }
}
