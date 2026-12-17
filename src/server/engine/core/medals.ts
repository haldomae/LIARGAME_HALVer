// メダル：保有枚数の操作と、有効・無効の判定
import type { MedalCommand } from "../../../shared/commands";
import type { UserId } from "../../../shared/types";
import type { MedalEntry, MedalItem, MedalTradeRecord } from "../../../shared/views";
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

/**
 * 保有メダルの合計（有効・無効）。medalEntries を作って数えるのと同じ結果を、並べ替えや一覧を作らずに求める
 * （画面データを作るたびに全員ぶん呼ばれるため）
 */
export function medalCounts(state: RootState, holder: UserId): { valid: number; invalid: number } {
  let valid = 0;
  let invalid = 0;
  for (const [owner, n] of Object.entries(state.medals.holdings[holder] ?? {})) {
    if (!(n > 0) || !state.users[owner]) continue;
    if (isMedalValid(state, owner)) valid += n;
    else invalid += n;
  }
  return { valid, invalid };
}

export function validMedalCount(state: RootState, holder: UserId): number {
  return medalCounts(state, holder).valid;
}


function assertUser(state: RootState, userId: UserId): void {
  if (typeof userId !== "string" || !state.users[userId]) throw new GameError(`ユーザー「${userId}」は存在しません`);
}

function assertCount(count: number): void {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) throw new GameError("枚数は0以上の整数で指定してください");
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

/** 保存する取引・消費の記録の上限 */
const MAX_TRADES = 1000;
const MAX_NOTE = 100;

/** 今メダルの取引を受け付けていない理由（受け付けているなら null） */
export function tradingRestriction(state: RootState): string | null {
  if (state.final.frozen) return "最終ランキングを確定した後は";
  if (state.medals.tradingClosed) return "メダル取引の締切後は";
  if (state.game2.phase === "playing") return "密輸ゲームの進行中は";
  return null;
}

/** 密輸ゲームの進行中・取引の締切後など、取引を原則受け付けないときか */
export function tradingRestricted(state: RootState): boolean {
  return tradingRestriction(state) !== null;
}

function assertTradingAllowed(state: RootState, exception: unknown): void {
  const r = tradingRestriction(state);
  if (r && exception !== true) {
    throw new GameError(`${r}、メダルの取引を受け付けていません（運営の判断で反映する場合は「例外として反映」を選んでください）`);
  }
}

/** 明細を名義ごとにまとめる（同じ名義が2回あれば足す）。0枚の行は除く */
function mergeItems(state: RootState, items: unknown, label: string): MedalItem[] {
  if (!Array.isArray(items)) throw new GameError(`${label}を読み取れませんでした`);
  const map = new Map<string, number>();
  for (const it of items as MedalItem[]) {
    assertUser(state, it?.owner);
    assertCount(it.count);
    if (it.count === 0) continue;
    map.set(it.owner, (map.get(it.owner) ?? 0) + it.count);
  }
  return state.userOrder.filter((id) => map.has(id)).map((owner) => ({ owner, count: map.get(owner)! }));
}

/** holder が items をすべて持っているか（足りなければ理由を投げる） */
function assertHas(state: RootState, holder: UserId, items: MedalItem[]): void {
  for (const it of items) {
    const have = getCount(state, holder, it.owner);
    if (have < it.count) {
      throw new GameError(`${userName(state, holder)} は ${userName(state, it.owner)} 名義のメダルを ${have} 枚しか持っていません（${it.count} 枚が必要）`);
    }
  }
}

function moveItems(draft: RootState, from: UserId, to: UserId | null, items: MedalItem[]): void {
  for (const it of items) {
    setCount(draft, from, it.owner, getCount(draft, from, it.owner) - it.count);
    if (to !== null) setCount(draft, to, it.owner, getCount(draft, to, it.owner) + it.count);
  }
}

function itemsText(state: RootState, items: MedalItem[]): string {
  return items.map((it) => `${userName(state, it.owner)}名義×${it.count}`).join("・");
}

function cleanNote(note: unknown): string {
  const n = typeof note === "string" ? note.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
  if (n.length > MAX_NOTE) throw new GameError(`メモは${MAX_NOTE}文字以内にしてください`);
  return n;
}

function pushRecord(draft: RootState, actor: Actor, rec: Omit<MedalTradeRecord, "id" | "at" | "operator" | "revertedBy">): MedalTradeRecord {
  const m = draft.medals;
  const full: MedalTradeRecord = { ...rec, id: m.nextTradeId++, at: Date.now(), operator: actor.role === "admin" ? (actor.operator ?? null) : null, revertedBy: null };
  m.trades.push(full);
  if (m.trades.length > MAX_TRADES) m.trades.splice(0, m.trades.length - MAX_TRADES);
  return full;
}

export function handleMedalCommand(draft: RootState, actor: Actor, cmd: MedalCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "medal/trade": {
      assertUser(draft, cmd.a);
      assertUser(draft, cmd.b);
      if (cmd.a === cmd.b) throw new GameError("同じ参加者どうしでは取引できません");
      const aGives = mergeItems(draft, cmd.aGives, "渡すメダル");
      const bGives = mergeItems(draft, cmd.bGives, "受け取るメダル");
      if (aGives.length === 0 && bGives.length === 0) throw new GameError("移動するメダルを1枚以上指定してください");
      const note = cleanNote(cmd.note);
      assertTradingAllowed(draft, cmd.exception);
      // 先にすべて確認してから動かす（一部だけ反映されることがないように）
      assertHas(draft, cmd.a, aGives);
      assertHas(draft, cmd.b, bGives);
      moveItems(draft, cmd.a, cmd.b, aGives);
      moveItems(draft, cmd.b, cmd.a, bGives);
      const exception = tradingRestricted(draft) && cmd.exception === true;
      const rec = pushRecord(draft, actor, { kind: "trade", a: cmd.a, b: cmd.b, aGives, bGives, note, exception, revertOf: null });
      const n = (id: UserId) => userName(draft, id);
      const parts = [aGives.length ? `${n(cmd.a)} → ${n(cmd.b)}：${itemsText(draft, aGives)}` : "", bGives.length ? `${n(cmd.b)} → ${n(cmd.a)}：${itemsText(draft, bGives)}` : ""].filter(Boolean);
      return `${exception ? "【例外】" : ""}取引 #${rec.id}　${parts.join(" ／ ")}${note ? `（${note}）` : ""}`;
    }
    case "medal/consume": {
      assertUser(draft, cmd.holder);
      const items = mergeItems(draft, cmd.items, "消費するメダル");
      if (items.length === 0) throw new GameError("消費するメダルを1枚以上指定してください");
      const note = cleanNote(cmd.note);
      assertTradingAllowed(draft, cmd.exception);
      assertHas(draft, cmd.holder, items);
      moveItems(draft, cmd.holder, null, items);
      const exception = tradingRestricted(draft) && cmd.exception === true;
      const rec = pushRecord(draft, actor, { kind: "consume", a: cmd.holder, b: null, aGives: items, bGives: [], note, exception, revertOf: null });
      return `${exception ? "【例外】" : ""}消費 #${rec.id}　${userName(draft, cmd.holder)}：${itemsText(draft, items)}${note ? `（${note}）` : ""}`;
    }
    case "medal/setTradingClosed": {
      if (typeof cmd.closed !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
      if (draft.medals.tradingClosed === cmd.closed) throw new GameError(cmd.closed ? "すでに締め切っています" : "まだ締め切っていません");
      if (!cmd.closed && draft.final.frozen) throw new GameError("最終集計の後は取引を再開できません。再集計する場合は、先に最終集計を取り消してください");
      draft.medals.tradingClosed = cmd.closed;
      return cmd.closed ? "メダル取引を締め切り（以降の取引は例外としてだけ反映）" : "メダル取引の締切を取り消し（取引を再開）";
    }
    case "medal/revertTrade": {
      const rec = draft.medals.trades.find((t) => t.id === cmd.id);
      if (!rec) throw new GameError(`記録 #${cmd.id} が見つかりません`);
      if (rec.revertOf !== null) throw new GameError("取り消しの記録は取り消せません。必要なら、もう一度取引として入力してください");
      if (rec.revertedBy !== null) throw new GameError(`記録 #${rec.id} はすでに取り消しています（#${rec.revertedBy}）`);
      for (const id of [rec.a, rec.b]) if (id !== null && !draft.users[id]) throw new GameError("削除された参加者が含まれるため、取り消せません");
      for (const it of [...rec.aGives, ...rec.bGives]) assertUser(draft, it.owner);
      if (rec.kind === "consume") {
        // 消費の取り消し：消費したメダルを持ち主に戻す
        for (const it of rec.aGives) setCount(draft, rec.a, it.owner, getCount(draft, rec.a, it.owner) + it.count);
      } else {
        // 取引の取り消し：逆向きに移動する（今の保有枚数が足りなければ取り消せない）
        assertHas(draft, rec.b!, rec.aGives);
        assertHas(draft, rec.a, rec.bGives);
        moveItems(draft, rec.b!, rec.a, rec.aGives);
        moveItems(draft, rec.a, rec.b!, rec.bGives);
      }
      const back = pushRecord(draft, actor, { kind: rec.kind, a: rec.a, b: rec.b, aGives: rec.aGives, bGives: rec.bGives, note: rec.note, exception: false, revertOf: rec.id });
      rec.revertedBy = back.id;
      return `${rec.kind === "consume" ? "消費" : "取引"} #${rec.id} を取り消し（#${back.id}）`;
    }
    case "medal/setInitialCount":
      assertCount(cmd.count);
      draft.medals.initialCount = cmd.count;
      return `初期枚数を ${cmd.count} 枚に設定`;
    case "medal/resetAll":
      draft.medals.holdings = {};
      for (const id of draft.userOrder) setCount(draft, id, id, draft.medals.initialCount);
      return `全員のメダルを初期状態（${draft.medals.initialCount}枚）に戻した`;
    case "medal/transfer": {
      assertTradingAllowed(draft, false);
      move(draft, cmd.from, cmd.to, cmd.owner, cmd.count);
      const n = (id: UserId) => userName(draft, id);
      return `${n(cmd.from)} → ${n(cmd.to)}：${n(cmd.owner)}のメダル ${cmd.count}枚`;
    }
    case "medal/exchange": {
      assertTradingAllowed(draft, false);
      move(draft, cmd.a, cmd.b, cmd.aGives.owner, cmd.aGives.count);
      move(draft, cmd.b, cmd.a, cmd.bGives.owner, cmd.bGives.count);
      const n = (id: UserId) => userName(draft, id);
      return `交換 ${n(cmd.a)}（${n(cmd.aGives.owner)}×${cmd.aGives.count}）⇔ ${n(cmd.b)}（${n(cmd.bGives.owner)}×${cmd.bGives.count}）`;
    }
    case "medal/publishRanking": {
      // 公開した時点の順位を保存する。その後のメダルの移動（秘密取引など）は、次に公開するまで中継画面に出ない
      // 載せる人は最終ランキングと同じ（有効メダルを1枚以上持っている人。敗退者も含む）
      const rows = rankUsers(draft, { includeEliminated: true }).filter((r) => r.validCount >= 1);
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
