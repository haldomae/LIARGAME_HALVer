// ゲーム2：密輸ゲーム
// 参加者はゲーム1の勝者（有効なユーザー）。2グループに分かれ、金額は管理者だけが操作する
// ※ 他のゲームを実装するときの見本としても使う
import type {
  Game2AdminView,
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
import { activeUserIds, userName, type RootState } from "../state";
import type { GameModule } from "./types";

export interface Game2State {
  phase: Game2Phase;
  /** ユーザーID → グループ番号 */
  groups: Record<UserId, Game2GroupNo>;
  amounts: [{ cash: number; smuggled: number }, { cash: number; smuggled: number }];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
}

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
        return `${GROUP_NAMES[cmd.group]}の${KIND_NAMES[cmd.kind]}を ${cmd.amount} に設定`;
      case "game2/addAmount":
        assertGroup(cmd.group);
        assertAmount(cmd.delta);
        g.amounts[cmd.group][cmd.kind] += cmd.delta;
        return `${GROUP_NAMES[cmd.group]}の${KIND_NAMES[cmd.kind]}を ${cmd.delta >= 0 ? "+" : ""}${cmd.delta}`;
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
        return `${GROUP_NAMES[cmd.group]}の密輸成功：${GROUP_NAMES[other]}の所持金 -${cmd.amount} → 密輸額 +${cmd.amount}`;
      }
      case "game2/setPhase":
        g.phase = cmd.phase;
        if (cmd.phase !== "finished") g.winner = null;
        return `密輸ゲームのフェーズを ${cmd.phase} に変更`;
      case "game2/settle": {
        assertGroup(cmd.winner);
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
    };
  },

  screenView(state) {
    return { screen: "game2", phase: state.game2.phase, groups: groupViews(state), winner: state.game2.winner, lastSmuggle: state.game2.lastSmuggle };
  },

  adminView(state) {
    return { phase: state.game2.phase, groups: groupViews(state), winner: state.game2.winner, lastSmuggle: state.game2.lastSmuggle };
  },
};
