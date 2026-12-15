// ゲーム1：英雄ゲーム
// 参加者は全ユーザー。3部屋に分かれ、配られた票を同じ部屋の自分以外に振り分ける。
// 投票 → 結果発表 を数ターン繰り返し、累計得票の多い上位の人が勝ち残る（勝者は管理者が選ぶ）
import {
  GAME1_DEFAULT_BALLOTS,
  type Game1AdminRoom,
  type Game1AdminMember,
  type Game1AdminView,
  type Game1Command,
  type Game1Member,
  type Game1Phase,
  type Game1PlayerView,
  type Game1Progress,
  type Game1RankEntry,
  type Game1RoomNo,
  type Game1ScreenView,
  type Game1VoteMap,
} from "../../../shared/games/game1";
import type { UserId } from "../../../shared/types";
import { requireAdmin, requirePlayer } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import type { GameModule } from "./types";

export interface Game1State {
  phase: Game1Phase;
  /** 今のターン番号（最初の投票開始で1になる） */
  turn: number;
  /** ユーザーID → 部屋番号 */
  rooms: Record<UserId, Game1RoomNo>;
  /** ユーザーID → 配る票数（設定していない人は基本の投票権 GAME1_DEFAULT_BALLOTS） */
  ballots: Record<UserId, number>;
  /** 今のターンの投票。投票者ID → 投票先ID → 票数（投票した人は空でもキーがある） */
  votes: Record<UserId, Game1VoteMap>;
  /** 締め切ったターンごとの得票。投票先ID → 票数 */
  results: Record<UserId, number>[];
  /** 管理者が直接操作した票数（累計得票に足す） */
  adjustments: Record<UserId, number>;
  /** 確定した勝者（発表前を含む） */
  winners: UserId[];
  /** 勝者を発表したか。発表するまで、勝者は参加者・投影用画面に送らず、敗退の処理もしない */
  announced: boolean;
  /**
   * 発表の取り消し用の記録（発表前・記録のない古いデータでは null）
   * - eliminated：発表で「有効 → 敗退」にした人（発表前から敗退していた人は入れない）
   * - locked：次のゲームへ進んだので、取り消せない
   */
  announcement: Game1Announcement | null;
  /** 各部屋の勝者の人数（0 は未設定）。勝者の確定は、全部屋でちょうどこの人数のときだけできる */
  winnersPerRoom: number;
  /** 投票権の使い切り（true = 締切時に残りの票を自動で均等に配る / false = 残りの票は消える） */
  requireAllBallots: boolean;
  /** 直前に締め切ったターンで、自動で投票された票数（投票者ID → 票数） */
  autoVotes: Record<UserId, number>;
  /** ターン数（開始前に決める。0 は未設定＝上限なし） */
  totalTurns: number;
  /** 部屋の名前（使用教室。部屋0〜2の順） */
  roomNames: string[];
}

export interface Game1Announcement {
  eliminated: UserId[];
  locked: boolean;
}

export function createGame1State(): Game1State {
  return {
    phase: "setup",
    turn: 0,
    rooms: {},
    ballots: {},
    votes: {},
    results: [],
    adjustments: {},
    winners: [],
    announced: false,
    announcement: null,
    winnersPerRoom: 0,
    requireAllBallots: true,
    autoVotes: {},
    totalTurns: 0,
    roomNames: [...GAME1_DEFAULT_ROOM_NAMES],
  };
}

/** その人に配る票数 */
function ballotsOf(state: RootState, id: UserId): number {
  return state.game1.ballots[id] ?? GAME1_DEFAULT_BALLOTS;
}

const ROOM_NOS = [0, 1, 2] as const;
/** 部屋の名前の初期値（使用教室。2026-12-15 決定：331・332・334。管理画面で変更できる） */
export const GAME1_DEFAULT_ROOM_NAMES = ["331教室", "332教室", "334教室"];
const roomName = (state: RootState, no: number) => state.game1.roomNames[no] || `部屋${no + 1}`;

function assertRoom(room: number): asserts room is Game1RoomNo {
  if (room !== 0 && room !== 1 && room !== 2) throw new GameError("部屋は0〜2で指定してください");
}

function assertCount(n: number, label: string): void {
  if (!Number.isInteger(n) || n < 0) throw new GameError(`${label}は0以上の整数で指定してください`);
}

function assertUser(state: RootState, userId: UserId): void {
  if (!state.users[userId]) throw new GameError(`ユーザー「${userId}」は存在しません`);
}

/**
 * n 票を targets に均等に配る。割り切れない分は、ランダムに選んだ人に1票ずつ
 * （例：15票を24人に → ランダムな15人に1票ずつ。50票を24人に → 全員に2票＋ランダムな2人に1票）
 */
function spreadEvenly(n: number, targets: UserId[]): Game1VoteMap {
  const out: Game1VoteMap = {};
  const each = Math.floor(n / targets.length);
  if (each > 0) for (const t of targets) out[t] = each;
  for (const t of shuffle(targets).slice(0, n - each * targets.length)) out[t] = (out[t] ?? 0) + 1;
  return out;
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function sum(map: Record<string, number>): number {
  return Object.values(map).reduce((a, b) => a + b, 0);
}

/** 部屋のメンバー（作成順。削除済みのユーザーは除く） */
function roomMembers(state: RootState, room: Game1RoomNo): UserId[] {
  return state.userOrder.filter((id) => state.game1.rooms[id] === room);
}

/** 今のターンの、同じ部屋の人からの得票 */
function currentReceived(state: RootState, target: UserId): number {
  const g = state.game1;
  const room = g.rooms[target];
  let n = 0;
  for (const [voter, map] of Object.entries(g.votes)) {
    if (voter !== target && g.rooms[voter] === room) n += map[target] ?? 0;
  }
  return n;
}

function lastTurn(state: RootState, id: UserId): number {
  const last = state.game1.results.at(-1);
  return last?.[id] ?? 0;
}

function total(state: RootState, id: UserId): number {
  const g = state.game1;
  return g.results.reduce((a, r) => a + (r[id] ?? 0), 0) + (g.adjustments[id] ?? 0);
}

/**
 * 見せてよい勝者。管理者には確定した勝者をそのまま、参加者・投影用画面には発表した後だけ返す
 * （発表前の勝者は、表示で隠すのではなく画面データに入れない）
 */
function visibleWinners(state: RootState, forAdmin: boolean): ReadonlySet<UserId> {
  const g = state.game1;
  return new Set(forAdmin || g.announced ? g.winners : []);
}

function rankEntry(state: RootState, id: UserId, winners: ReadonlySet<UserId>): Omit<Game1RankEntry, "rank"> {
  return {
    id,
    name: state.users[id]?.name ?? id,
    lastTurn: lastTurn(state, id),
    total: total(state, id),
    winner: winners.has(id),
  };
}

/** 累計得票の多い順（同数なら作成順）。順位は同数なら同順位（例：1, 2, 2, 4） */
function ranking(state: RootState, room: Game1RoomNo, winners: ReadonlySet<UserId>): Game1RankEntry[] {
  const sorted = roomMembers(state, room)
    .map((id) => rankEntry(state, id, winners))
    .sort((a, b) => b.total - a.total);
  return sorted.map((r) => ({ ...r, rank: sorted.findIndex((x) => x.total === r.total) + 1 }));
}

/**
 * 勝者の候補：得票上位から勝者の人数ぶん。
 * 境界（勝者の人数番目と次の人）が同票なら、境界より上の人だけを候補にし、同票の人を tied として返す
 */
function suggestWinners(ranked: Game1RankEntry[], count: number): Pick<Game1AdminRoom, "suggestedWinners" | "tiedAtBoundary" | "tiedSeats"> {
  if (count <= 0) return { suggestedWinners: [], tiedAtBoundary: [], tiedSeats: 0 };
  if (ranked.length <= count) return { suggestedWinners: ranked.map((r) => r.id), tiedAtBoundary: [], tiedSeats: 0 };
  const boundary = ranked[count - 1]!.total;
  if (ranked[count]!.total !== boundary) return { suggestedWinners: ranked.slice(0, count).map((r) => r.id), tiedAtBoundary: [], tiedSeats: 0 };
  const above = ranked.filter((r) => r.total > boundary).map((r) => r.id);
  return {
    suggestedWinners: above,
    tiedAtBoundary: ranked.filter((r) => r.total === boundary).map((r) => r.id),
    tiedSeats: count - above.length,
  };
}

/** 発表を取り消せない理由（取り消せるなら null） */
function cancelBlockedReason(state: RootState): string | null {
  const g = state.game1;
  if (!g.announced) return "勝者はまだ発表していません";
  if (!g.announcement) return "発表したときの記録がないため取り消せません（この機能より前に発表したデータです）";
  if (g.announcement.locked) return "次のゲームへ進んだため、英雄ゲームの発表は取り消せません";
  return null;
}

/** 次のゲームへ進んだら、英雄ゲームの発表を取り消せなくする */
export function lockGame1Announcement(draft: RootState): void {
  if (draft.game1.announcement) draft.game1.announcement.locked = true;
}

/** 投票中だけ、部屋の投票済み人数を返す。誰が投票したかは含めない */
function progress(state: RootState, room: Game1RoomNo): Game1Progress | null {
  if (state.game1.phase !== "voting") return null;
  const ids = roomMembers(state, room);
  return { voted: ids.filter((id) => state.game1.votes[id]).length, total: ids.length };
}

function member(state: RootState, id: UserId): Game1Member {
  return { id, name: state.users[id]?.name ?? id };
}

/** 投票中に部屋を移ったユーザーの、今のターンの投票と、その人への投票を取り消す */
function clearVotesOf(draft: RootState, userId: UserId): void {
  const g = draft.game1;
  delete g.votes[userId];
  for (const map of Object.values(g.votes)) delete map[userId];
}

export const game1: GameModule<Game1Command, Game1PlayerView, Game1ScreenView, Game1AdminView> = {
  handle(draft, actor, cmd) {
    const g = draft.game1;

    if (cmd.type === "game1/vote") {
      const voter = requirePlayer(actor);
      if (draft.screen !== "game1") throw new GameError("今は英雄ゲームの時間ではありません");
      if (g.phase !== "voting") throw new GameError("今は投票できません");
      const room = g.rooms[voter];
      if (room === undefined) throw new GameError("あなたはどの部屋にも入っていません");
      if (typeof cmd.votes !== "object" || cmd.votes === null) throw new GameError("投票の内容を読み取れませんでした");

      // 送った票は変更できない。今回の分を、これまでの投票に足す
      const add: Game1VoteMap = {};
      for (const [target, count] of Object.entries(cmd.votes)) {
        assertCount(count, "票数");
        if (count === 0) continue;
        if (target === voter) throw new GameError("自分には投票できません");
        if (!draft.users[target] || g.rooms[target] !== room) throw new GameError("同じ部屋の人にだけ投票できます");
        add[target] = count;
      }
      const adding = sum(add);
      if (adding === 0) throw new GameError("投票する票を1票以上入力してください");
      const before = g.votes[voter] ?? {};
      const ballots = ballotsOf(draft, voter);
      const used = sum(before);
      if (used + adding > ballots) {
        throw new GameError(`残りの票が足りません（残り：${ballots - used}票 / 投票しようとした票：${adding}票）`);
      }
      const merged: Game1VoteMap = { ...before };
      for (const [target, count] of Object.entries(add)) merged[target] = (merged[target] ?? 0) + count;
      g.votes[voter] = merged;
      return `${userName(draft, voter)} が投票（+${adding}票・計${used + adding}票）`;
    }

    requireAdmin(actor);
    switch (cmd.type) {
      case "game1/autoAssign": {
        const ids = shuffle(draft.userOrder);
        if (ids.length < ROOM_NOS.length) throw new GameError("ユーザーが3人以上必要です");
        g.rooms = {};
        g.votes = {};
        ids.forEach((id, i) => (g.rooms[id] = (i % ROOM_NOS.length) as Game1RoomNo));
        return `ユーザー ${ids.length} 人を3部屋に自動で振り分け`;
      }
      case "game1/assign": {
        assertUser(draft, cmd.userId);
        if (cmd.room !== null) assertRoom(cmd.room);
        const before = g.rooms[cmd.userId];
        if (cmd.room === null) delete g.rooms[cmd.userId];
        else g.rooms[cmd.userId] = cmd.room;
        const moved = before !== (cmd.room ?? undefined);
        const cleared = moved && g.phase === "voting";
        if (cleared) clearVotesOf(draft, cmd.userId);
        const where = cmd.room === null ? "部屋から外した" : `${roomName(draft, cmd.room)}に変更`;
        return `${userName(draft, cmd.userId)} を${where}${cleared ? "（今のターンの投票を取り消し）" : ""}`;
      }
      case "game1/setBallots": {
        assertCount(cmd.count, "票数");
        if (cmd.userIds.length === 0) throw new GameError("票数を設定するユーザーを選んでください");
        for (const id of cmd.userIds) assertUser(draft, id);
        for (const id of cmd.userIds) g.ballots[id] = cmd.count;
        return cmd.userIds.length === 1
          ? `${userName(draft, cmd.userIds[0]!)} の票数を ${cmd.count} 票に設定`
          : `${cmd.userIds.length} 人の票数を ${cmd.count} 票に設定`;
      }
      case "game1/transferBallots": {
        assertUser(draft, cmd.from);
        assertUser(draft, cmd.to);
        assertCount(cmd.count, "票数");
        if (cmd.count === 0) throw new GameError("1票以上を指定してください");
        if (cmd.from === cmd.to) throw new GameError("同じ人の間では投票権を譲渡できません");
        const have = ballotsOf(draft, cmd.from);
        if (have < cmd.count) throw new GameError(`${userName(draft, cmd.from)} の投票権は ${have} 票しかありません`);
        // 投票中は、このターンにまだ使っていない票だけ譲渡できる（使った票より投票権が少なくならないように）
        const used = g.phase === "voting" ? sum(g.votes[cmd.from] ?? {}) : 0;
        if (have - cmd.count < used) {
          throw new GameError(
            `${userName(draft, cmd.from)} はこのターンにすでに ${used} 票を投票しています。譲渡できるのは、まだ使っていない ${have - used} 票までです`,
          );
        }
        g.ballots[cmd.from] = have - cmd.count;
        g.ballots[cmd.to] = ballotsOf(draft, cmd.to) + cmd.count;
        return `${userName(draft, cmd.from)} → ${userName(draft, cmd.to)} へ投票権を ${cmd.count} 票譲渡（${userName(draft, cmd.from)}：${have - cmd.count}票 / ${userName(draft, cmd.to)}：${g.ballots[cmd.to]}票）`;
      }
      case "game1/transferVotes": {
        assertUser(draft, cmd.from);
        assertUser(draft, cmd.to);
        assertCount(cmd.count, "票数");
        if (cmd.count === 0) throw new GameError("1票以上を指定してください");
        if (cmd.from === cmd.to) throw new GameError("同じ人の間では累計得票を譲渡できません");
        // 部屋が違う人へも譲渡できる（順位は部屋ごとに付くので、それぞれの部屋の順位に反映される）
        if (g.rooms[cmd.from] === undefined || g.rooms[cmd.to] === undefined) throw new GameError("部屋に入っていない人とは、累計得票を譲渡できません");
        if (g.phase === "finished") throw new GameError("勝者を確定した後は累計得票を譲渡できません。譲渡する場合はフェーズを戻してください");
        const have = total(draft, cmd.from);
        if (have < cmd.count) throw new GameError(`${userName(draft, cmd.from)} の累計得票は ${have} 票しかありません`);
        g.adjustments[cmd.from] = (g.adjustments[cmd.from] ?? 0) - cmd.count;
        g.adjustments[cmd.to] = (g.adjustments[cmd.to] ?? 0) + cmd.count;
        return `${userName(draft, cmd.from)} → ${userName(draft, cmd.to)} へ累計得票を ${cmd.count} 票譲渡`;
      }
      case "game1/setRequireAllBallots":
        if (typeof cmd.required !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
        g.requireAllBallots = cmd.required;
        return `英雄ゲームの投票権を「${cmd.required ? "すべて使うことを必須" : "使い残しを許可"}」に設定`;
      case "game1/setWinnersPerRoom":
        assertCount(cmd.count, "勝者の人数");
        g.winnersPerRoom = cmd.count;
        return `英雄ゲームの勝者の人数を、各部屋 ${cmd.count} 人に設定`;
      case "game1/setRoomNames": {
        if (!Array.isArray(cmd.names) || cmd.names.length !== ROOM_NOS.length) throw new GameError("3部屋ぶんの名前を指定してください");
        const names = cmd.names.map((n) => (typeof n === "string" ? n.trim() : ""));
        if (names.some((n) => !n || n.length > 20)) throw new GameError("部屋の名前は1〜20文字で入力してください");
        if (new Set(names).size !== names.length) throw new GameError("部屋の名前が重複しています");
        g.roomNames = names;
        return `英雄ゲームの部屋の名前を「${names.join("・")}」に設定`;
      }
      case "game1/setTotalTurns":
        if (!Number.isInteger(cmd.count) || cmd.count < 1) throw new GameError("ターン数は1以上の整数で指定してください");
        if (cmd.count < g.turn) throw new GameError(`すでにターン${g.turn}まで進んでいます。${g.turn} 以上を指定してください`);
        g.totalTurns = cmd.count;
        return `英雄ゲームのターン数を ${cmd.count} に設定`;
      case "game1/startTurn": {
        if (g.phase === "voting") throw new GameError("すでに投票中です");
        if (g.totalTurns <= 0) throw new GameError("先にターン数を設定してください（ターン数を決めないと投票を始められません）");
        if (g.turn >= g.totalTurns) {
          throw new GameError(`設定したターン数（${g.totalTurns}）に達しています。続ける場合はターン数を増やしてください`);
        }
        if (g.phase === "finished") throw new GameError("勝者が確定しています。続ける場合はフェーズを戻してください");
        if (Object.keys(g.rooms).length === 0) throw new GameError("先に部屋を割り当ててください");
        g.turn += 1;
        g.votes = {};
        g.autoVotes = {};
        g.phase = "voting";
        return `英雄ゲーム ターン${g.turn} の投票を開始`;
      }
      case "game1/close": {
        if (g.phase !== "voting") throw new GameError("投票中ではありません");
        // 使い切り：使われていない票を、同じ部屋の自分以外の人へ自動で均等に配る
        g.autoVotes = {};
        let autoTotal = 0;
        if (g.requireAllBallots) {
          for (const voter of draft.userOrder) {
            const room = g.rooms[voter];
            if (room === undefined) continue;
            const mine = g.votes[voter] ?? {};
            const left = ballotsOf(draft, voter) - sum(mine);
            const targets = roomMembers(draft, room).filter((id) => id !== voter);
            if (left <= 0 || targets.length === 0) continue;
            const merged: Game1VoteMap = { ...mine };
            for (const [target, n] of Object.entries(spreadEvenly(left, targets))) merged[target] = (merged[target] ?? 0) + n;
            g.votes[voter] = merged;
            g.autoVotes[voter] = left;
            autoTotal += left;
          }
        }
        const result: Record<UserId, number> = {};
        for (const id of draft.userOrder) {
          if (g.rooms[id] === undefined) continue;
          const n = currentReceived(draft, id);
          if (n > 0) result[id] = n;
        }
        g.results.push(result);
        g.phase = "result";
        return `英雄ゲーム ターン${g.turn} の投票を締め切り${autoTotal > 0 ? `（使われなかった ${autoTotal} 票を自動で配分）` : ""}`;
      }
      case "game1/adjustVotes": {
        assertUser(draft, cmd.userId);
        if (!Number.isInteger(cmd.delta)) throw new GameError("票数は整数で指定してください");
        g.adjustments[cmd.userId] = (g.adjustments[cmd.userId] ?? 0) + cmd.delta;
        return `${userName(draft, cmd.userId)} の累計得票を ${cmd.delta >= 0 ? "+" : ""}${cmd.delta}`;
      }
      case "game1/setTotal": {
        assertUser(draft, cmd.userId);
        if (!Number.isInteger(cmd.total)) throw new GameError("票数は整数で指定してください");
        const delta = cmd.total - total(draft, cmd.userId);
        g.adjustments[cmd.userId] = (g.adjustments[cmd.userId] ?? 0) + delta;
        return `${userName(draft, cmd.userId)} の累計得票を ${cmd.total} に設定`;
      }
      case "game1/setPhase":
        // 発表済みのままフェーズを戻すと、勝者の記録がないのに敗退だけが残ってしまうので、先に発表を取り消してもらう
        if (g.announced && cmd.phase !== "finished") {
          throw new GameError("勝者を発表済みです。フェーズを戻す場合は、先に「発表を取り消す」を行ってください");
        }
        g.phase = cmd.phase;
        if (cmd.phase !== "finished") {
          // 確定（未発表）を取り消す
          g.winners = [];
          g.announcement = null;
        }
        return `英雄ゲームのフェーズを ${cmd.phase} に変更`;
      case "game1/settle": {
        if (g.announced) throw new GameError("勝者はすでに発表済みです。変更する場合は、先に「発表を取り消す」を行ってください");
        if (g.winnersPerRoom <= 0) throw new GameError("先に勝者の人数（各部屋）を設定してください");
        for (const id of cmd.winners) {
          assertUser(draft, id);
          if (g.rooms[id] === undefined) throw new GameError(`${userName(draft, id)} はどの部屋にも入っていません`);
        }
        const winners = new Set(cmd.winners);
        // 人のいる部屋はすべて、勝者がちょうど設定した人数でないと確定できない
        for (const room of ROOM_NOS) {
          const members = roomMembers(draft, room);
          if (members.length === 0) continue;
          const n = members.filter((id) => winners.has(id)).length;
          if (n !== g.winnersPerRoom) {
            throw new GameError(`${roomName(draft, room)}の勝者が ${n} 人です。各部屋 ${g.winnersPerRoom} 人ちょうどにしてください`);
          }
        }
        // 敗退の処理は発表のときに行う（発表前に参加者の画面へ「敗退」が出て、勝者が分かってしまわないように）
        const losers = draft.userOrder.filter((id) => g.rooms[id] !== undefined && !winners.has(id));
        g.winners = draft.userOrder.filter((id) => winners.has(id));
        g.phase = "finished";
        return `英雄ゲームの勝者を確定（未発表：勝者 ${winners.size} 人 / 発表時に ${losers.length} 人が敗退）`;
      }
      case "game1/announce": {
        if (g.phase !== "finished" || g.winners.length === 0) throw new GameError("先に勝者を確定してください");
        if (g.announced) throw new GameError("勝者はすでに発表済みです");
        const winners = new Set(g.winners);
        const losers = draft.userOrder.filter((id) => g.rooms[id] !== undefined && !winners.has(id));
        // 取り消しのために、この発表で敗退にした人だけを記録する（他のゲームなどで既に敗退していた人は含めない）
        const eliminated: UserId[] = [];
        for (const id of losers) {
          const user = draft.users[id]!;
          if (user.status === "active") {
            user.status = "eliminated";
            user.eliminatedIn = "game1";
            eliminated.push(id);
          }
        }
        g.announced = true;
        g.announcement = { eliminated, locked: false };
        return `英雄ゲームの勝者を発表（勝者 ${winners.size} 人 / ${losers.length} 人が敗退）`;
      }
      case "game1/cancelAnnounce": {
        const blocked = cancelBlockedReason(draft);
        if (blocked) throw new GameError(blocked);
        // 発表で敗退にした人のうち、今も「英雄ゲームで敗退」のままの人だけを有効に戻す
        // （その後に管理者が手で状態を変えた人は、その操作を優先してそのままにする）
        let restored = 0;
        for (const id of g.announcement!.eliminated) {
          const user = draft.users[id];
          if (user?.status === "eliminated" && user.eliminatedIn === "game1") {
            user.status = "active";
            user.eliminatedIn = null;
            restored++;
          }
        }
        g.announced = false;
        g.announcement = null;
        return `英雄ゲームの勝者の発表を取り消し（${restored} 人の敗退を取り消し。勝者は確定済み・未発表に戻る）`;
      }
    }
  },

  playerView(state, userId) {
    const g = state.game1;
    const room = g.rooms[userId] ?? null;
    const winners = visibleWinners(state, false);
    return {
      screen: "game1",
      phase: g.phase,
      turn: g.turn,
      totalTurns: g.totalTurns,
      myRoom: room,
      myRoomName: room === null ? null : roomName(state, room),
      ballots: ballotsOf(state, userId),
      requireAllBallots: g.requireAllBallots,
      // 他人の投票内容は送らない。自分の投票も、投票先は送らず使った票数だけ
      used: sum(g.votes[userId] ?? {}),
      autoVoted: g.autoVotes[userId] ?? 0,
      voted: g.votes[userId] !== undefined,
      candidates: room === null ? [] : roomMembers(state, room).filter((id) => id !== userId).map((id) => member(state, id)),
      progress: room === null ? null : progress(state, room),
      ranking: room === null ? [] : ranking(state, room, winners),
      winnersPerRoom: g.winnersPerRoom,
      announced: g.announced,
      // 勝者の発表後だけ、自分が勝ったか負けたかを返す
      myResult: g.phase !== "finished" || !g.announced || room === null ? null : winners.has(userId) ? "winner" : "loser",
    };
  },

  screenView(state) {
    const g = state.game1;
    const winners = visibleWinners(state, false);
    return {
      screen: "game1",
      phase: g.phase,
      turn: g.turn,
      totalTurns: g.totalTurns,
      winnersPerRoom: g.winnersPerRoom,
      announced: g.announced,
      rooms: ROOM_NOS.map((no) => ({ no, name: roomName(state, no), ranking: ranking(state, no, winners), progress: progress(state, no) })),
    };
  },

  adminView(state) {
    const g = state.game1;
    const winners = visibleWinners(state, true);
    return {
      phase: g.phase,
      turn: g.turn,
      totalTurns: g.totalTurns,
      roomNames: [...g.roomNames],
      winners: g.winners,
      announced: g.announced,
      cancelBlockedReason: g.announced ? cancelBlockedReason(state) : null,
      winnersPerRoom: g.winnersPerRoom,
      requireAllBallots: g.requireAllBallots,
      rooms: ROOM_NOS.map((no): Game1AdminRoom => {
        const ranked = ranking(state, no, winners);
        return {
          no,
          name: roomName(state, no),
          ...suggestWinners(ranked, g.winnersPerRoom),
          members: ranked.map((r): Game1AdminMember => {
            const votes = g.votes[r.id] ?? {};
            return {
              ...r,
              ballots: ballotsOf(state, r.id),
              used: sum(votes),
              voted: g.votes[r.id] !== undefined,
              currentReceived: currentReceived(state, r.id),
              votes,
              adjustment: g.adjustments[r.id] ?? 0,
            };
          }),
        };
      }),
    };
  },
};
