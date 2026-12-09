// 最終順位の得点
// - 有効メダル枚数制（初期値）：持っている有効なメダルの枚数がそのまま得点
// - メダル価値・ポイント制：メダルごとに発行者のグレードの価値を数え、交換ボーナス・ミッション報酬を足す
// グレードは保存せず、発行者の今の状態（発表済みの結果）から毎回決める。
// そのため、フェーズの切り替え・発表の取り消し・バックアップの復元のあとも自動で正しい値になり、
// 発表前の勝敗がグレードから漏れることもない
import type { ScoringCommand } from "../../../shared/commands";
import { DEFAULT_SCORING, type MedalGrade, type ScoreBreakdown, type ScoringSettings } from "../../../shared/scoring";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";
import { isMedalValid, validMedalCount } from "./medals";

export type ScoringMode = "count" | "points";

export function scoringMode(state: RootState): ScoringMode {
  return state.scoring.mode;
}

/**
 * メダルのグレード（発行者の勝ち残り状況。発表済みの結果だけを見る）
 * - 英雄ゲームは「勝者の発表」後、密輸ゲームは勝利チームの確定後、少数決は勝ち残りの確定後に上がる
 */
export function gradeOf(state: RootState, owner: UserId): MedalGrade {
  if (!isMedalValid(state, owner)) return "invalid";
  const g3 = state.game3;
  if (g3.phase === "finished" && g3.settled && g3.survivors.includes(owner)) return "gold";
  const g2 = state.game2;
  if (g2.winner !== null && g2.groups[owner] === g2.winner) return "silver";
  const g1 = state.game1;
  if (g1.announced && g1.winners.includes(owner)) return "bronze";
  return "standard";
}

/** グレードの価値 */
export function gradeValue(settings: ScoringSettings, grade: MedalGrade): number {
  return grade === "invalid" ? 0 : settings.grades[grade];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 1人の得点の内訳（ポイント制のとき） */
export function scoreBreakdown(state: RootState, holder: UserId): ScoreBreakdown {
  const s = state.scoring;
  const map = state.medals.holdings[holder] ?? {};
  let base = 0;
  let otherCount = 0;
  let otherValue = 0;
  const otherIssuers = new Set<UserId>();
  for (const [owner, count] of Object.entries(map)) {
    if (count <= 0) continue;
    const value = gradeValue(s, gradeOf(state, owner));
    // 無効なメダル（価値0）は、基本の価値にもボーナスにも数えない
    if (value <= 0) continue;
    base += value * count;
    if (owner !== holder) {
      otherCount += count;
      otherValue += value * count;
      otherIssuers.add(owner);
    }
  }
  let bonus = 0;
  switch (s.bonus.kind) {
    case "fixed":
      bonus = s.bonus.value * otherCount;
      break;
    case "multiplier":
      bonus = otherValue * (s.bonus.value - 1);
      break;
    case "collection":
      bonus = s.bonus.value * otherIssuers.size;
      break;
  }
  bonus = Math.max(0, bonus);
  if (s.bonus.cap > 0) bonus = Math.min(bonus, s.bonus.cap);
  const mission = missionReward(state, holder);
  return { base: round1(base), bonus: round1(bonus), mission, total: round1(base + bonus + mission) };
}

/** ミッション達成の報酬（ポイント制で、ミッションが有効なときだけ） */
function missionReward(state: RootState, holder: UserId): number {
  const m = state.missions;
  if (!m.enabled || state.scoring.missionPoints <= 0) return 0;
  return m.achievements[holder] ? state.scoring.missionPoints : 0;
}

/** 1人の得点 */
export function scoreOf(state: RootState, userId: UserId): number {
  return state.scoring.mode === "points" ? scoreBreakdown(state, userId).total : validMedalCount(state, userId);
}

export interface RankedRow {
  id: UserId;
  name: string;
  rank: number;
  score: number;
  validCount: number;
  active: boolean;
}

/**
 * 得点の多い順に並べる（同点は同順位。同点の中は作成順）
 * minScore より低い人と、includeEliminated が false のときの敗退者は除く
 */
export function rankUsers(state: RootState, opts: { includeEliminated: boolean; minScore?: number }): RankedRow[] {
  const rows = state.userOrder
    .filter((id) => state.users[id])
    .map((id) => ({
      id,
      name: state.users[id]!.name,
      score: scoreOf(state, id),
      validCount: validMedalCount(state, id),
      active: state.users[id]!.status === "active",
    }))
    .filter((r) => r.score >= (opts.minScore ?? Number.NEGATIVE_INFINITY) && (opts.includeEliminated || r.active))
    .sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.score === r.score) + 1 }));
}

function assertNumber(n: unknown, label: string, min: number, max: number): number {
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw new GameError(`${label}は ${min}〜${max} で指定してください`);
  return Math.round(n * 10) / 10;
}

export function handleScoringCommand(draft: RootState, actor: Actor, cmd: ScoringCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "scoring/set": {
      if (draft.scoring.locked) throw new GameError("得点のルールは本番用に固定されています。変更する場合は、先に固定を解除してください");
      const s = cmd.settings;
      if (!s || (s.mode !== "count" && s.mode !== "points")) throw new GameError("集計方式を選んでください");
      if (!["none", "fixed", "multiplier", "collection"].includes(s.bonus?.kind)) throw new GameError("交換ボーナスの種類を選んでください");
      draft.scoring = {
        mode: s.mode,
        grades: {
          standard: assertNumber(s.grades?.standard, "STANDARD の価値", 0, 100),
          bronze: assertNumber(s.grades?.bronze, "BRONZE の価値", 0, 100),
          silver: assertNumber(s.grades?.silver, "SILVER の価値", 0, 100),
          gold: assertNumber(s.grades?.gold, "GOLD の価値", 0, 100),
        },
        bonus: {
          kind: s.bonus.kind,
          value: assertNumber(s.bonus.value, "ボーナスの数値", s.bonus.kind === "multiplier" ? 1 : 0, 100),
          cap: assertNumber(s.bonus.cap, "ボーナスの上限", 0, 10000),
        },
        missionPoints: assertNumber(s.missionPoints, "ミッションの報酬", 0, 100),
        locked: false,
      };
      return s.mode === "count"
        ? "得点のルールを「有効メダル枚数制」に設定"
        : `得点のルールを「ポイント制」に設定（STANDARD ${draft.scoring.grades.standard}・BRONZE ${draft.scoring.grades.bronze}・SILVER ${draft.scoring.grades.silver}・GOLD ${draft.scoring.grades.gold}、ボーナス ${s.bonus.kind}）`;
    }
    case "scoring/lock":
      if (typeof cmd.locked !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
      draft.scoring.locked = cmd.locked;
      return cmd.locked ? "得点のルールを本番用に固定" : "得点のルールの固定を解除";
  }
}

export { DEFAULT_SCORING };
