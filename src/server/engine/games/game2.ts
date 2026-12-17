// ゲーム2：密輸ゲーム
// 参加者はゲーム1の勝者（有効なユーザー）。2グループに分かれ、金額は管理者だけが操作する
// ※ 他のゲームを実装するときの見本としても使う
import type {
  Game2AdminView,
  Game2Battle,
  Game2BattleInput,
  Game2PersonStats,
  Game2Rules,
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
import { judgeBattle } from "../../../shared/games/game2";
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
  settings: Game2Rules;
  /** 対戦の記録（古い順）。smuggler / inspector は参加者ID（表示用の名前は画面データを作るときに付ける） */
  battles: (Omit<Game2Battle, "turn"> & { smuggler?: UserId | null; inspector?: UserId | null })[];
  /** ターン数（0 は未設定）。1ターン＝両チームが1回ずつ密輸する */
  totalTurns: number;
  /** 1チームの人数の目安（0 は全員を半分ずつ） */
  teamSize: number;
  /** 延長戦として追加したターン数 */
  overtime: number;
}

/** 初期資金100億円・1回の上限10億円を基本にする（ターン数は別に、開始前に設定する） */
export const GAME2_DEFAULT_SETTINGS: Game2Rules = {
  initialCash: 10_000_000_000,
  maxSmuggle: 1_000_000_000,
  // ダウトが外れたときは宣言額の半額を払う（原作どおり）。入れ先は密輸した側の密輸額。どちらもリハーサルで決める
  penaltyRate: 50,
  penaltyTo: "smuggled",
};
/** 保存する対戦の記録の上限（状態が大きくなりすぎないように） */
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
    // 全24回戦（A・Bチームがそれぞれ12回密輸する）を基本にする
    totalTurns: 12,
    teamSize: 24,
    overtime: 0,
  };
}

/** グループごとの密輸した回数 */
function battleCounts(g: Game2State): [number, number] {
  const counts: [number, number] = [0, 0];
  for (const b of g.battles) counts[b.attacker] += 1;
  return counts;
}

/** 画面に出す対戦の記録（参加者IDは外し、名前を付ける。結果が出た後に記録するので、全員に見せてよい） */
function battleView(state: RootState, b: Game2State["battles"][number], turn: number): Game2Battle {
  // 古いデータの extra（延長戦か）は使わない
  const { smuggler, inspector, extra: _extra, ...rest } = b as Game2State["battles"][number] & { extra?: boolean };
  return {
    ...rest,
    turn,
    penalty: b.penalty ?? 0,
    smugglerName: smuggler ? userName(state, smuggler) : null,
    inspectorName: inspector ? userName(state, inspector) : null,
  };
}

function battleProgress(state: RootState, all = false): Game2BattleProgress {
  const g = state.game2;
  // 対戦ごとのターン（密輸した側の何回目の密輸か）
  const seen: [number, number] = [0, 0];
  const views = g.battles.map((b) => battleView(state, b, ++seen[b.attacker]));
  const counts = battleCounts(g);
  return {
    totalTurns: g.totalTurns,
    totalBattles: g.totalTurns * 2,
    nextBattle: Math.min(g.battles.length + 1, Math.max(g.totalTurns * 2, 1)),
    overtime: g.overtime,
    turn: Math.max(counts[0], counts[1]),
    maxSmuggle: g.settings.maxSmuggle,
    total: g.battles.length,
    counts,
    recent: (all ? views : views.slice(-RECENT_BATTLES)).reverse(),
  };
}

/** 個人の記録（密輸役・検査役） */
function personStats(state: RootState, id: UserId): Game2PersonStats {
  const g = state.game2;
  const st: Game2PersonStats = {
    id,
    name: userName(state, id),
    group: g.groups[id] ?? null,
    smuggleCount: 0,
    smuggleSuccess: 0,
    smuggledAmount: 0,
    lostAmount: 0,
    inspectCount: 0,
    inspectSuccess: 0,
    gainedAmount: 0,
    penaltyPaid: 0,
  };
  for (const b of g.battles) {
    if (b.smuggler === id) {
      st.smuggleCount++;
      if (b.result === "smuggled") {
        st.smuggleSuccess++;
        st.smuggledAmount += b.amount;
      }
      if (b.result === "caught") st.lostAmount += b.amount;
    }
    if (b.inspector === id) {
      st.inspectCount++;
      if (b.result === "caught") {
        st.inspectSuccess++;
        st.gainedAmount += b.amount;
      }
      st.penaltyPaid += b.penalty ?? 0;
    }
  }
  return st;
}

const GROUP_NAMES = ["Aグループ", "Bグループ"] as const;

/** 最終資金（所持金＋密輸額）が多いグループ。同点・対戦前は null */
function leaderOf(g: Game2State): Game2GroupNo | null {
  if (g.battles.length === 0) return null;
  const [a, b] = g.amounts.map((x) => x.cash + x.smuggled) as [number, number];
  return a === b ? null : a > b ? 0 : 1;
}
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
    total: g.amounts[no].cash + g.amounts[no].smuggled,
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
        if (g.phase !== "setup") throw new GameError("自動の振り分けは開始前（準備中）だけ行えます。開始後は1人ずつ移動してください");
        // 勝ち残りで在室している人だけ（敗退者・途中退室者は振り分けない）
        const ids = shuffle(activeUserIds(draft).filter((id) => !draft.users[id]?.left));
        if (ids.length < 2) throw new GameError("勝ち残りの参加者が2人以上必要です");
        g.groups = {};
        ids.forEach((id, i) => (g.groups[id] = (i % 2) as Game2GroupNo));
        const [a, b] = [Math.ceil(ids.length / 2), Math.floor(ids.length / 2)];
        const warn = g.teamSize > 0 && (a !== g.teamSize || b !== g.teamSize) ? `（目安の ${g.teamSize} 人ずつと違います）` : "";
        return `勝ち残りの参加者 ${ids.length} 人を2グループに自動で振り分け（A ${a} 人・B ${b} 人）${warn}`;
      }
      case "game2/setTeamSize":
        if (!Number.isInteger(cmd.count) || cmd.count < 0 || cmd.count > 500) throw new GameError("チームの人数は0〜500で指定してください");
        g.teamSize = cmd.count;
        return `密輸ゲームの1チームの人数の目安を ${cmd.count === 0 ? "全員を半分ずつ" : `${cmd.count} 人`}に設定`;
      case "game2/addOvertime": {
        const [ca, cb] = battleCounts(g);
        if (g.phase !== "playing") throw new GameError("延長戦は進行中に追加できます");
        if (ca < g.totalTurns || cb < g.totalTurns) throw new GameError(`まだ設定した回数を終えていません（A ${ca} 回・B ${cb} 回 / 各 ${g.totalTurns} 回）`);
        g.totalTurns += 1;
        g.overtime += 1;
        return `密輸ゲームの延長戦（${g.overtime}回目）を追加（全 ${g.totalTurns * 2} 回戦・各チーム ${g.totalTurns} 回）`;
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
      case "game2/setTotalTurns": {
        if (!Number.isInteger(cmd.count) || cmd.count < 1) throw new GameError("ターン数は1以上の整数で指定してください");
        const done = Math.max(...battleCounts(g));
        if (cmd.count < done) throw new GameError(`すでにターン${done}まで進んでいます。${done} 以上を指定してください`);
        g.totalTurns = cmd.count;
        return `密輸ゲームの回戦数を 全${cmd.count * 2}回戦（各チーム ${cmd.count} 回ずつ密輸）に設定`;
      }
      case "game2/setPhase": {
        if (cmd.phase === "playing" && g.totalTurns <= 0) throw new GameError("先にターン数を設定してください（ターン数を決めないと始められません）");
        // 準備中から始めるとき（まだ対戦がない）は、両チームの所持金を初期資金にする
        const starting = g.phase === "setup" && cmd.phase === "playing" && g.battles.length === 0;
        if (starting) {
          g.amounts = [
            { cash: g.settings.initialCash, smuggled: 0 },
            { cash: g.settings.initialCash, smuggled: 0 },
          ];
          g.lastSmuggle = null;
        }
        g.phase = cmd.phase;
        if (cmd.phase !== "finished") g.winner = null;
        return starting ? `密輸ゲームを開始（両チームの所持金を ${formatYen(g.settings.initialCash)} に）` : `密輸ゲームのフェーズを ${cmd.phase} に変更`;
      }
      case "game2/setRules": {
        const rules = cmd.rules;
        if (!rules) throw new GameError("ルールを読み取れませんでした");
        for (const [n, label] of [
          [rules.initialCash, "初期資金"],
          [rules.maxSmuggle, "トランクの上限"],
        ] as const) {
          if (!Number.isSafeInteger(n) || n <= 0) throw new GameError(`${label}は1円以上の金額で指定してください`);
        }
        if (!Number.isFinite(rules.penaltyRate) || rules.penaltyRate < 0 || rules.penaltyRate > 100) throw new GameError("ダウトが外れたときの割合は 0〜100％ で指定してください");
        if (rules.penaltyTo !== "smuggled" && rules.penaltyTo !== "cash") throw new GameError("支払いの入れ先を選んでください");
        g.settings = { initialCash: rules.initialCash, maxSmuggle: rules.maxSmuggle, penaltyRate: rules.penaltyRate, penaltyTo: rules.penaltyTo };
        const from = g.battles.length > 0 ? `第${g.battles.length + 1}回戦から適用・` : "";
        return `密輸ゲームのルールを設定（${from}初期資金 ${formatYen(rules.initialCash)}・トランクの上限 ${formatYen(rules.maxSmuggle)}・ダウトが外れたら宣言額の ${rules.penaltyRate}％を${rules.penaltyTo === "smuggled" ? "密輸額" : "所持金"}へ）`;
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
        const b = cmd.battle;
        if (!b) throw new GameError("対戦の内容を読み取れませんでした");
        assertGroup(b.attacker);
        if (g.phase !== "playing") throw new GameError("対戦を記録できるのは「進行中」のときだけです");
        if (g.winner !== null) throw new GameError("勝敗が確定しています");
        if (g.battles.length >= MAX_BATTLES) throw new GameError(`対戦の記録は ${MAX_BATTLES} 回までです`);
        const att = b.attacker;
        const ins = (1 - att) as Game2GroupNo;
        if (g.totalTurns <= 0) throw new GameError("先にターン数を設定してください");
        const attCount = battleCounts(g)[att];
        if (attCount >= g.totalTurns) {
          throw new GameError(`${GROUP_NAMES[att]}は設定したターン数（${g.totalTurns}）ぶん密輸しました。続ける場合はターン数を増やしてください`);
        }
        if (b.smuggler && g.groups[b.smuggler] !== att) throw new GameError(`密輸役は${GROUP_NAMES[att]}の人を選んでください`);
        if (b.inspector && g.groups[b.inspector] !== ins) throw new GameError(`検査役は${GROUP_NAMES[ins]}の人を選んでください`);
        if (b.decision !== "pass" && b.decision !== "doubt") throw new GameError("パスかダウトかを選んでください");
        const trunk = b.trunk;
        if (!Number.isSafeInteger(trunk) || trunk < 0) throw new GameError("トランクの金額は0円以上で指定してください");
        if (trunk > g.settings.maxSmuggle) throw new GameError(`トランクに入れられるのは ${formatYen(g.settings.maxSmuggle)} までです`);
        const declared = b.decision === "doubt" ? b.declared : 0;
        if (b.decision === "doubt" && (!Number.isSafeInteger(declared) || declared <= 0)) throw new GameError("ダウトの宣言額を1円以上で入力してください");

        // 原作ルールで結果とお金の動きを決める
        const { result, amount, penalty } = judgeBattle(trunk, b.decision, declared, g.settings.penaltyRate);
        // お金が足りるか（足りなければ記録しない）
        const needIns = (result === "smuggled" ? amount : 0) + penalty;
        if (needIns > g.amounts[ins].cash) throw new GameError(`${GROUP_NAMES[ins]}の所持金（${formatYen(g.amounts[ins].cash)}）が足りません（必要：${formatYen(needIns)}）`);
        if (result === "caught" && amount > g.amounts[att].cash) throw new GameError(`${GROUP_NAMES[att]}の所持金（${formatYen(g.amounts[att].cash)}）が足りません（必要：${formatYen(amount)}）`);
        if (result === "smuggled") {
          g.amounts[ins].cash -= amount;
          g.amounts[att].smuggled += amount;
        }
        if (result === "caught") {
          // 検査成功：トランクの中身は、密輸した側の所持金から検査した側の所持金へ
          g.amounts[att].cash -= amount;
          g.amounts[ins].cash += amount;
        }
        if (penalty > 0) {
          g.amounts[ins].cash -= penalty;
          g.amounts[att][g.settings.penaltyTo] += penalty;
        }
        const no = g.battles.length + 1;
        g.battles.push({ no, attacker: att, result, amount, penalty, decision: b.decision, declared, smuggler: b.smuggler || null, inspector: b.inspector || null });
        if (result !== "empty") {
          g.lastSmuggle = { no: (g.lastSmuggle?.no ?? 0) + 1, group: att, groupName: GROUP_NAMES[att], amount: result === "falseDoubt" ? penalty : amount, kind: result, penalty };
        }
        const who = (id: UserId | null | undefined) => (id ? `（${userName(draft, id)}）` : "");
        const head = `第${no}回戦 / 全${g.totalTurns * 2}回戦（${GROUP_NAMES[att]}の${attCount + 1}回目の密輸）：`;
        switch (result) {
          case "smuggled":
            return `${head}${GROUP_NAMES[att]}${who(b.smuggler)}の密輸成功 ${formatYen(amount)}${penalty > 0 ? `・ダウトが外れて${GROUP_NAMES[ins]}${who(b.inspector)}が ${formatYen(penalty)} を支払い` : ""}`;
          case "caught":
            return `${head}${GROUP_NAMES[ins]}${who(b.inspector)}の検査成功（${GROUP_NAMES[att]}${who(b.smuggler)}から ${formatYen(amount)} を没収）`;
          case "falseDoubt":
            return `${head}空のトランクにダウト。${GROUP_NAMES[ins]}${who(b.inspector)}が ${formatYen(penalty)} を支払い`;
          default:
            return `${head}${GROUP_NAMES[att]}${who(b.smuggler)}は空のトランクでパス（お金の動きなし）`;
        }
      }
      case "game2/settle": {
        assertGroup(cmd.winner);
        // 対戦を記録している場合は、両チームの密輸の回数がそろってから勝敗を決める（時間切れでも同じ）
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
      battles: battleProgress(state),
      myStats: g.groups[userId] !== undefined ? personStats(state, userId) : null,
    };
  },

  screenView(state) {
    const g = state.game2;
    return { screen: "game2", phase: g.phase, groups: groupViews(state), winner: g.winner, lastSmuggle: g.lastSmuggle, battles: battleProgress(state) };
  },

  adminView(state) {
    const g = state.game2;
    return {
      phase: g.phase,
      groups: groupViews(state),
      winner: g.winner,
      lastSmuggle: g.lastSmuggle,
      battles: battleProgress(state, true),
      initialCash: g.settings.initialCash,
      rules: g.settings,
      people: state.userOrder.filter((id) => g.groups[id] !== undefined).map((id) => personStats(state, id)),
      teamSize: g.teamSize,
      unassigned: state.userOrder.filter((id) => g.groups[id] === undefined && state.users[id]?.status === "active" && !state.users[id]?.left),
      inactiveMembers: state.userOrder.filter((id) => g.groups[id] !== undefined && (state.users[id]?.status !== "active" || state.users[id]?.left)),
      leader: leaderOf(g),
    };
  },
};
