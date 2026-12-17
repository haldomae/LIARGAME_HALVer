// ゲーム1：英雄ゲーム
// 参加者は全ユーザー。3部屋に分かれ、配られた票を同じ部屋の自分以外に振り分ける。
// 投票 → 結果発表 を数ターン繰り返し、累計得票の多い上位の人が勝ち残る（勝者は管理者が選ぶ）
import {
  GAME1_DEFAULT_BALLOTS,
  GAME1_DEFAULT_TURNS,
  GAME1_DEFAULT_WINNERS,
  type Game1TieMode,
  type Game1UnusedMode,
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
  /** 使わなかった票の扱い（繰り越し / 消滅）。自動で均等に配る方式は 2026-12-17 に廃止 */
  unusedMode: Game1UnusedMode;
  /** 前の回戦から繰り越した票数（次に締め切るまで使える） */
  carry: Record<UserId, number>;
  /** その回戦だけの譲渡で増減した票数（締め切ると消える） */
  turnExtra: Record<UserId, number>;
  /** 同票のときの扱い */
  tieMode: Game1TieMode;
  /** 決選投票で1人に配る票数 */
  runoffBallots: number;
  /** 決選投票中（または直前の結果が決選投票）なら、投票先の人。通常の回戦では null */
  runoff: { targets: UserId[] } | null;
  /** 決選投票を行った回数 */
  runoffCount: number;
  /** 決選投票ごとの得票（通常の回戦の results とは分けて持つ）。投票先ID → 票数 */
  runoffResults: Record<UserId, number>[];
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
    winnersPerRoom: GAME1_DEFAULT_WINNERS,
    unusedMode: "expire",
    carry: {},
    turnExtra: {},
    // 勝ち残りの境界で同票なら決選投票を行う（2026-12-17 確定）
    tieMode: "runoff",
    runoffBallots: 0,
    runoffResults: [],
    runoff: null,
    runoffCount: 0,
    totalTurns: GAME1_DEFAULT_TURNS,
    roomNames: [...GAME1_DEFAULT_ROOM_NAMES],
  };
}

/** その人の基本の投票権（毎回戦） */
function ballotsOf(state: RootState, id: UserId): number {
  return state.game1.ballots[id] ?? GAME1_DEFAULT_BALLOTS;
}

/** この回戦に使える票数（基本＋繰り越し＋この回戦だけの譲渡。決選投票では決選投票の票数） */
function availableOf(state: RootState, id: UserId): number {
  const g = state.game1;
  if (g.runoff) return g.runoffBallots > 0 ? g.runoffBallots : ballotsOf(state, id);
  return Math.max(0, ballotsOf(state, id) + (g.carry[id] ?? 0) + (g.turnExtra[id] ?? 0));
}

/** 決選投票の投票先（決選投票中でなければ null） */
function runoffTargets(state: RootState): ReadonlySet<UserId> | null {
  return state.game1.runoff ? new Set(state.game1.runoff.targets) : null;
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
    runoffVotes: state.game1.runoffResults.reduce((a, r) => a + (r[id] ?? 0), 0),
    winner: winners.has(id),
  };
}

/**
 * 累計得票の多い順（累計が同じなら決選投票の得票の多い順、それも同じなら作成順）。
 * 順位は累計と決選投票の得票がどちらも同じなら同順位（例：1, 2, 2, 4）
 */
function ranking(state: RootState, room: Game1RoomNo, winners: ReadonlySet<UserId>): Game1RankEntry[] {
  const sorted = roomMembers(state, room)
    .map((id) => rankEntry(state, id, winners))
    .sort((a, b) => b.total - a.total || b.runoffVotes - a.runoffVotes);
  return sorted.map((r) => ({ ...r, rank: sorted.findIndex((x) => x.total === r.total && x.runoffVotes === r.runoffVotes) + 1 }));
}

/**
 * 勝者の候補：得票上位から勝者の人数ぶん。
 * 境界（勝者の人数番目と次の人）が同票なら、境界より上の人だけを候補にし、同票の人を tied として返す
 */
function suggestWinners(ranked: Game1RankEntry[], count: number): Pick<Game1AdminRoom, "suggestedWinners" | "tiedAtBoundary" | "tiedSeats"> {
  if (count <= 0) return { suggestedWinners: [], tiedAtBoundary: [], tiedSeats: 0 };
  if (ranked.length <= count) return { suggestedWinners: ranked.map((r) => r.id), tiedAtBoundary: [], tiedSeats: 0 };
  // 順位（累計→決選投票の得票）で境界を見る
  const boundary = ranked[count - 1]!.rank;
  if (ranked[count]!.rank !== boundary) return { suggestedWinners: ranked.slice(0, count).map((r) => r.id), tiedAtBoundary: [], tiedSeats: 0 };
  const above = ranked.filter((r) => r.rank < boundary).map((r) => r.id);
  return {
    suggestedWinners: above,
    tiedAtBoundary: ranked.filter((r) => r.rank === boundary).map((r) => r.id),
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

/** 設定を変えたとき、どの回戦から適用されるかの説明（操作ログ用） */
function appliesFrom(state: RootState): string {
  const g = state.game1;
  if (g.phase === "setup" || g.turn === 0) return "";
  return g.phase === "voting" ? `（ターン${g.turn}の途中で変更）` : `（ターン${g.turn + 1}から適用）`;
}

/** 次のゲームへ進んだら、英雄ゲームの発表を取り消せなくする */
export function lockGame1Announcement(draft: RootState): void {
  if (draft.game1.announcement) draft.game1.announcement.locked = true;
}

/** 投票中だけ、部屋の投票済み人数を返す。誰が投票したかは含めない */
function progress(state: RootState, room: Game1RoomNo): Game1Progress | null {
  if (state.game1.phase !== "voting") return null;
  const ids = roomMembers(state, room);
  // 決選投票は、同票の人がいる教室だけで行う
  const targets = runoffTargets(state);
  if (targets && !ids.some((id) => targets.has(id))) return null;
  return { voted: ids.filter((id) => state.game1.votes[id]).length, total: ids.length };
}

function member(state: RootState, id: UserId): Game1Member {
  return { id, name: state.users[id]?.name ?? id };
}

/** 投票できる相手（同じ部屋の自分以外。決選投票では同票の人だけ） */
function candidatesOf(state: RootState, userId: UserId, room: Game1RoomNo): Game1Member[] {
  const targets = runoffTargets(state);
  return roomMembers(state, room)
    .filter((id) => id !== userId && (!targets || targets.has(id)))
    .map((id) => member(state, id));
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
        if (g.runoff && !g.runoff.targets.includes(target)) throw new GameError("決選投票では、同票になった人にだけ投票できます");
        add[target] = count;
      }
      const adding = sum(add);
      if (adding === 0) throw new GameError("投票する票を1票以上入力してください");
      const before = g.votes[voter] ?? {};
      const ballots = availableOf(draft, voter);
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
        if (g.phase !== "setup") throw new GameError("自動の振り分けは開始前（準備中）だけ行えます。開始後は1人ずつ移動してください");
        // 途中退室・敗退した人は振り分けない
        const ids = shuffle(draft.userOrder.filter((id) => draft.users[id]?.status === "active" && !draft.users[id]?.left));
        if (ids.length < ROOM_NOS.length) throw new GameError("参加者が3人以上必要です");
        g.rooms = {};
        g.votes = {};
        ids.forEach((id, i) => (g.rooms[id] = (i % ROOM_NOS.length) as Game1RoomNo));
        return `参加者 ${ids.length} 人を3教室に自動で振り分け`;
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
        if (cmd.scope !== "turn" && cmd.scope !== "permanent") throw new GameError("譲渡の範囲（この回戦だけ／以降も）を選んでください");
        if (g.runoff && g.phase === "voting") throw new GameError("決選投票の間は投票権を譲渡できません");
        if (g.phase === "finished") throw new GameError("勝者を確定した後は投票権を譲渡できません");
        const avail = availableOf(draft, cmd.from);
        // 投票中は、この回戦にまだ使っていない票だけ譲渡できる（使った票より少なくならないように）
        const used = g.phase === "voting" ? sum(g.votes[cmd.from] ?? {}) : 0;
        if (avail - cmd.count < used) {
          throw new GameError(
            used > 0
              ? `${userName(draft, cmd.from)} はこの回戦にすでに ${used} 票を投票しています。譲渡できるのは、まだ使っていない ${avail - used} 票までです`
              : `${userName(draft, cmd.from)} の投票権は ${avail} 票しかありません`,
          );
        }
        if (cmd.scope === "permanent") {
          const base = ballotsOf(draft, cmd.from);
          if (base < cmd.count) throw new GameError(`${userName(draft, cmd.from)} の基本の投票権は ${base} 票しかありません（以降も続く譲渡は、基本の投票権から行います）`);
          g.ballots[cmd.from] = base - cmd.count;
          g.ballots[cmd.to] = ballotsOf(draft, cmd.to) + cmd.count;
        } else {
          g.turnExtra[cmd.from] = (g.turnExtra[cmd.from] ?? 0) - cmd.count;
          g.turnExtra[cmd.to] = (g.turnExtra[cmd.to] ?? 0) + cmd.count;
        }
        const when = cmd.scope === "permanent" ? "以降のすべての回戦" : g.phase === "voting" ? `ターン${g.turn}だけ` : `次の回戦（ターン${g.turn + 1}）だけ`;
        return `${userName(draft, cmd.from)} → ${userName(draft, cmd.to)} へ投票権を ${cmd.count} 票譲渡（${when}。${userName(draft, cmd.from)}：${availableOf(draft, cmd.from)}票 / ${userName(draft, cmd.to)}：${availableOf(draft, cmd.to)}票）`;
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
      case "game1/setUnusedMode":
        if (cmd.mode !== "carry" && cmd.mode !== "expire") throw new GameError("使わなかった票の扱いを選んでください");
        g.unusedMode = cmd.mode;
        return `英雄ゲームの使わなかった票を「${cmd.mode === "carry" ? "次の回戦に繰り越す" : "消滅する"}」に設定${appliesFrom(draft)}`;
      case "game1/setTieMode":
        if (cmd.mode !== "runoff" && cmd.mode !== "manual") throw new GameError("同票のときの扱いを選んでください");
        g.tieMode = cmd.mode;
        return `英雄ゲームの同票のときの扱いを「${cmd.mode === "runoff" ? "決選投票" : "運営が選ぶ"}」に設定${appliesFrom(draft)}`;
      case "game1/setRunoffBallots":
        if (!Number.isInteger(cmd.count) || cmd.count < 0 || cmd.count > 100) throw new GameError("決選投票の票数は0〜100で指定してください（0 は通常の回戦と同じ）");
        if (g.runoff && g.phase === "voting") throw new GameError("決選投票の間は変更できません");
        g.runoffBallots = cmd.count;
        return `英雄ゲームの決選投票の票数を${cmd.count === 0 ? "通常の回戦と同じ（基本の投票権）" : `1人 ${cmd.count} 票`}に設定`;
      case "game1/startRunoff": {
        if (g.phase !== "result") throw new GameError("決選投票は、投票を締め切った後（結果発表）に始められます");
        if (g.tieMode !== "runoff") throw new GameError("同票のときの扱いが「運営が選ぶ」になっています。決選投票を行う場合は設定を変えてください");
        const targets = ROOM_NOS.flatMap((no) => suggestWinners(ranking(draft, no, new Set()), g.winnersPerRoom).tiedAtBoundary);
        if (targets.length === 0) throw new GameError("勝ち残りの境界で同票になっている人はいません");
        g.runoff = { targets };
        g.runoffCount += 1;
        g.votes = {};
        g.phase = "voting";
        return `英雄ゲームの決選投票（${g.runoffCount}回目）を開始（投票先：${targets.map((id) => userName(draft, id)).join("、")}）`;
      }
      case "game1/setWinnersPerRoom":
        assertCount(cmd.count, "勝者の人数");
        if (g.announced) throw new GameError("勝者を発表した後は変更できません");
        g.winnersPerRoom = cmd.count;
        return `英雄ゲームの勝ち残りの人数を、各教室 ${cmd.count} 人（合計 ${cmd.count * ROOM_NOS.length} 人）に設定${appliesFrom(draft)}`;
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
        return `英雄ゲームの回戦数を ${cmd.count} に設定${appliesFrom(draft)}`;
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
        g.runoff = null;
        g.phase = "voting";
        return `英雄ゲーム ターン${g.turn} の投票を開始`;
      }
      case "game1/close": {
        if (g.phase !== "voting") throw new GameError("投票中ではありません");
        const result: Record<UserId, number> = {};
        for (const id of draft.userOrder) {
          if (g.rooms[id] === undefined) continue;
          const n = currentReceived(draft, id);
          if (n > 0) result[id] = n;
        }
        g.phase = "result";
        // 決選投票の結果は、通常の回戦の結果と分けて記録する
        if (g.runoff) {
          g.runoffResults.push(result);
          return `英雄ゲームの決選投票（${g.runoffCount}回目）を締め切り`;
        }
        g.results.push(result);
        // 使わなかった票：繰り越しなら次の回戦に足し、消滅なら捨てる。この回戦だけの譲渡はここで終わる
        const nextCarry: Record<UserId, number> = {};
        let unused = 0;
        for (const id of draft.userOrder) {
          if (g.rooms[id] === undefined) continue;
          const left = availableOf(draft, id) - sum(g.votes[id] ?? {});
          if (left <= 0) continue;
          unused += left;
          if (g.unusedMode === "carry") nextCarry[id] = left;
        }
        g.carry = nextCarry;
        g.turnExtra = {};
        const note = unused === 0 ? "" : g.unusedMode === "carry" ? `（使われなかった ${unused} 票は次の回戦に繰り越し）` : `（使われなかった ${unused} 票は消滅）`;
        return `英雄ゲーム ターン${g.turn} の投票を締め切り${note}`;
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
      ballots: availableOf(state, userId),
      baseBallots: ballotsOf(state, userId),
      carried: g.runoff ? 0 : (g.carry[userId] ?? 0),
      turnBonus: g.runoff ? 0 : (g.turnExtra[userId] ?? 0),
      unusedMode: g.unusedMode,
      runoff: g.runoff !== null,
      // 他人の投票内容は送らない。自分の投票も、投票先は送らず使った票数だけ
      used: sum(g.votes[userId] ?? {}),
      voted: g.votes[userId] !== undefined,
      candidates: room === null ? [] : candidatesOf(state, userId, room),
      progress: room === null ? null : progress(state, room),
      ranking: room === null ? [] : ranking(state, room, winners),
      rooms: ROOM_NOS.map((no) => ({ no, name: roomName(state, no), ranking: ranking(state, no, winners) })),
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
      runoff: g.runoff !== null,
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
      unusedMode: g.unusedMode,
      tieMode: g.tieMode,
      runoffBallots: g.runoffBallots,
      runoffTargets: g.runoff ? [...g.runoff.targets] : null,
      runoffCount: g.runoffCount,
      assignedCount: Object.keys(g.rooms).filter((id) => state.users[id]).length,
      unassigned: state.userOrder.filter((id) => g.rooms[id] === undefined && state.users[id]?.status === "active" && !state.users[id]?.left),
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
              ballots: availableOf(state, r.id),
              baseBallots: ballotsOf(state, r.id),
              carried: g.runoff ? 0 : (g.carry[r.id] ?? 0),
              turnBonus: g.runoff ? 0 : (g.turnExtra[r.id] ?? 0),
              left: !!state.users[r.id]?.left,
              eliminated: state.users[r.id]?.status === "eliminated",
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
