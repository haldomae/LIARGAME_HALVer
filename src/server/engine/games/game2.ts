// ゲーム2：密輸ゲーム
// 参加者はゲーム1の勝者（有効なユーザー）。2グループに分かれ、金額は管理者だけが操作する
// ※ 他のゲームを実装するときの見本としても使う
import type {
  Game2AdminView,
  Game2Battle,
  Game2BattleProgress,
  Game2Command,
  Game2GroupNo,
  Game2GroupView,
  Game2Phase,
  Game2PlayerView,
  Game2ScreenView,
  Game2SmuggleEvent,
} from "../../../shared/games/game2";
import type { UserId } from "../../../shared/types";
import { requireAdmin } from "../actor";
import { GameError } from "../errors";
import { formatYen } from "../../../shared/money";
import { activeUserIds, userName, type RootState } from "../state";
import type { GameModule } from "./types";

export interface Game2State {
  phase: Game2Phase;
  /** ユーザーID → グループ番号 */
  groups: Record<UserId, Game2GroupNo>;
  amounts: [{ cash: number; smuggled: number }, { cash: number; smuggled: number }];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  /** ルール（金額は円単位） */
  settings: { initialCash: number; maxSmuggle: number; regularBattles: number };
  /** 対戦の記録（古い順） */
  battles: Game2Battle[];
}

/** 初期資金100億円・1回の上限10億円・通常戦24回（各チーム12回）を基本にする */
export const GAME2_DEFAULT_SETTINGS = { initialCash: 10_000_000_000, maxSmuggle: 1_000_000_000, regularBattles: 24 };
/** 保存する対戦の記録の上限（延長戦が続いても状態が大きくなりすぎないように） */
const MAX_BATTLES = 200;
/** 画面に送る直近の対戦の件数 */
const RECENT_BATTLES = 30;

export function createGame2State(): Game2State {
  return {
    phase: "setup",
    groups: {},
    amounts: [
      { cash: 0, smuggled: 0 },
      { cash: 0, smuggled: 0 },
    ],
    winner: null,
    lastSmuggle: null,
    settings: { ...GAME2_DEFAULT_SETTINGS },
    battles: [],
  };
}

/** グループごとの密輸した回数 */
function battleCounts(g: Game2State): [number, number] {
  const counts: [number, number] = [0, 0];
  for (const b of g.battles) counts[b.attacker] += 1;
  return counts;
}

function battleProgress(g: Game2State): Game2BattleProgress {
  return {
    regularBattles: g.settings.regularBattles,
    maxSmuggle: g.settings.maxSmuggle,
    total: g.battles.length,
    counts: battleCounts(g),
    extra: g.battles.length > g.settings.regularBattles,
    recent: g.battles.slice(-RECENT_BATTLES).reverse(),
  };
}

const GROUP_NAMES = ["Aグループ", "Bグループ"] as const;
const KIND_NAMES = { cash: "所持金", smuggled: "密輸額" } as const;

function assertGroup(group: number): asserts group is Game2GroupNo {
  if (group !== 0 && group !== 1) throw new GameError("グループは0か1で指定してください");
}

function assertAmount(n: number): void {
  if (!Number.isFinite(n)) throw new GameError("金額は数値で指定してください");
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function groupViews(state: RootState): Game2GroupView[] {
  const g = state.game2;
  return ([0, 1] as const).map((no) => ({
    no,
    name: GROUP_NAMES[no],
    cash: g.amounts[no].cash,
    smuggled: g.amounts[no].smuggled,
    members: state.userOrder
      .filter((id) => g.groups[id] === no)
      .map((id) => ({ id, name: state.users[id]?.name ?? id })),
  }));
}

export const game2: GameModule<Game2Command, Game2PlayerView, Game2ScreenView, Game2AdminView> = {
  handle(draft, actor, cmd) {
    requireAdmin(actor); // ゲーム2はプレイヤーが操作するものがない
    const g = draft.game2;
    switch (cmd.type) {
      case "game2/autoAssign": {
        const ids = shuffle(activeUserIds(draft));
        if (ids.length < 2) throw new GameError("有効なユーザーが2人以上必要です");
        g.groups = {};
        ids.forEach((id, i) => (g.groups[id] = (i % 2) as Game2GroupNo));
        return `有効なユーザー ${ids.length} 人を2グループに自動で振り分け`;
      }
      case "game2/assign": {
        if (!draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
        if (cmd.group === null) {
          delete g.groups[cmd.userId];
          return `${userName(draft, cmd.userId)} をグループから外した`;
        }
        assertGroup(cmd.group);
        g.groups[cmd.userId] = cmd.group;
        return `${userName(draft, cmd.userId)} を${GROUP_NAMES[cmd.group]}に変更`;
      }
      case "game2/setAmount":
        assertGroup(cmd.group);
        assertAmount(cmd.amount);
        g.amounts[cmd.group][cmd.kind] = cmd.amount;
        return `${GROUP_NAMES[cmd.group]}の${KIND_NAMES[cmd.kind]}を ${formatYen(cmd.amount)} に設定`;
      case "game2/addAmount":
        assertGroup(cmd.group);
        assertAmount(cmd.delta);
        g.amounts[cmd.group][cmd.kind] += cmd.delta;
        return `${GROUP_NAMES[cmd.group]}の${KIND_NAMES[cmd.kind]}を ${cmd.delta >= 0 ? "+" : ""}${formatYen(cmd.delta)}`;
      case "game2/smuggle": {
        assertGroup(cmd.group);
        assertAmount(cmd.amount);
        if (cmd.amount <= 0) throw new GameError("密輸額は1以上で指定してください");
        const other = (1 - cmd.group) as Game2GroupNo;
        const otherCash = g.amounts[other].cash;
        if (cmd.amount > otherCash) {
          throw new GameError(`${GROUP_NAMES[other]}の所持金（${otherCash}）を超える額は密輸できません`);
        }
        g.amounts[other].cash -= cmd.amount;
        g.amounts[cmd.group].smuggled += cmd.amount;
        g.lastSmuggle = { no: (g.lastSmuggle?.no ?? 0) + 1, group: cmd.group, groupName: GROUP_NAMES[cmd.group], amount: cmd.amount };
        return `${GROUP_NAMES[cmd.group]}の密輸成功：${GROUP_NAMES[other]}の所持金 -${formatYen(cmd.amount)} → 密輸額 +${formatYen(cmd.amount)}`;
      }
      case "game2/setPhase":
        g.phase = cmd.phase;
        if (cmd.phase !== "finished") g.winner = null;
        return `密輸ゲームのフェーズを ${cmd.phase} に変更`;
      case "game2/setRules": {
        for (const [n, label] of [
          [cmd.initialCash, "初期資金"],
          [cmd.maxSmuggle, "密輸の上限"],
        ] as const) {
          if (!Number.isSafeInteger(n) || n <= 0) throw new GameError(`${label}は1円以上の金額で指定してください`);
        }
        if (!Number.isInteger(cmd.regularBattles) || cmd.regularBattles < 2 || cmd.regularBattles % 2 !== 0) {
          throw new GameError("通常戦の対戦数は、両チームの回数がそろうよう2以上の偶数で指定してください");
        }
        g.settings = { initialCash: cmd.initialCash, maxSmuggle: cmd.maxSmuggle, regularBattles: cmd.regularBattles };
        return `密輸ゲームのルールを設定（初期資金 ${formatYen(cmd.initialCash)}・密輸の上限 ${formatYen(cmd.maxSmuggle)}・通常戦 ${cmd.regularBattles} 戦）`;
      }
      case "game2/resetCash":
        g.amounts = [
          { cash: g.settings.initialCash, smuggled: 0 },
          { cash: g.settings.initialCash, smuggled: 0 },
        ];
        g.battles = [];
        g.lastSmuggle = null;
        return `両グループの所持金を初期資金（${formatYen(g.settings.initialCash)}）にし、密輸額と対戦の記録を消去`;
      case "game2/recordBattle": {
        assertGroup(cmd.attacker);
        if (g.phase !== "playing") throw new GameError("対戦を記録できるのは「進行中」のときだけです");
        if (g.winner !== null) throw new GameError("勝敗が確定しています");
        if (g.battles.length >= MAX_BATTLES) throw new GameError(`対戦の記録は ${MAX_BATTLES} 回までです`);
        const other = (1 - cmd.attacker) as Game2GroupNo;
        const no = g.battles.length + 1;
        const extra = no > g.settings.regularBattles;
        const event = (kind: "smuggled" | "caught", amount: number): Game2SmuggleEvent => ({
          no: (g.lastSmuggle?.no ?? 0) + 1,
          group: cmd.attacker,
          groupName: GROUP_NAMES[cmd.attacker],
          amount,
          kind,
        });
        if (cmd.result === "smuggled") {
          assertAmount(cmd.amount);
          if (!Number.isSafeInteger(cmd.amount) || cmd.amount <= 0) throw new GameError("密輸額は1円以上で指定してください");
          if (cmd.amount > g.settings.maxSmuggle) throw new GameError(`1回の密輸は ${formatYen(g.settings.maxSmuggle)} までです`);
          if (cmd.amount > g.amounts[other].cash) {
            throw new GameError(`${GROUP_NAMES[other]}の所持金（${formatYen(g.amounts[other].cash)}）を超えています`);
          }
          g.amounts[other].cash -= cmd.amount;
          g.amounts[cmd.attacker].smuggled += cmd.amount;
          g.battles.push({ no, attacker: cmd.attacker, result: "smuggled", amount: cmd.amount, extra });
          g.lastSmuggle = event("smuggled", cmd.amount);
          return `${extra ? "延長戦 " : ""}第${no}戦：${GROUP_NAMES[cmd.attacker]}の密輸成功（${formatYen(cmd.amount)}）`;
        }
        if (cmd.result === "caught") {
          // 検査成功は、新しいお金の動きを作らない（記録と演出だけ）
          g.battles.push({ no, attacker: cmd.attacker, result: "caught", amount: 0, extra });
          g.lastSmuggle = event("caught", 0);
          return `${extra ? "延長戦 " : ""}第${no}戦：${GROUP_NAMES[other]}の検査成功（${GROUP_NAMES[cmd.attacker]}の密輸を阻止）`;
        }
        throw new GameError("対戦の結果を読み取れませんでした");
      }
      case "game2/settle": {
        assertGroup(cmd.winner);
        // 対戦を記録している場合は、両チームの密輸の回数がそろってから勝敗を決める（延長戦・時間切れでも同じ）
        const [a, b] = battleCounts(g);
        if (a !== b) {
          throw new GameError(`両チームの対戦回数がそろっていません（${GROUP_NAMES[0]} ${a} 回・${GROUP_NAMES[1]} ${b} 回）。回数をそろえてから勝敗を確定してください`);
        }
        const losers = Object.entries(g.groups).filter(([, no]) => no !== cmd.winner).map(([id]) => id);
        for (const id of losers) {
          const user = draft.users[id];
          if (user && user.status === "active") {
            user.status = "eliminated";
            user.eliminatedIn = "game2";
          }
        }
        g.winner = cmd.winner;
        g.phase = "finished";
        return `${GROUP_NAMES[cmd.winner]}の勝利を確定（${losers.length} 人が敗退）`;
      }
    }
  },

  playerView(state, userId) {
    const g = state.game2;
    return {
      screen: "game2",
      phase: g.phase,
      myGroup: g.groups[userId] ?? null,
      groups: groupViews(state),
      winner: g.winner,
      lastSmuggle: g.lastSmuggle,
      battles: battleProgress(g),
    };
  },

  screenView(state) {
    const g = state.game2;
    return { screen: "game2", phase: g.phase, groups: groupViews(state), winner: g.winner, lastSmuggle: g.lastSmuggle, battles: battleProgress(g) };
  },

  adminView(state) {
    const g = state.game2;
    return {
      phase: g.phase,
      groups: groupViews(state),
      winner: g.winner,
      lastSmuggle: g.lastSmuggle,
      battles: { ...battleProgress(g), recent: [...g.battles].reverse() },
      initialCash: g.settings.initialCash,
    };
  },
};
