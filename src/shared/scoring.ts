// 得点のルール（有効メダル枚数制／メダル価値・ポイント制）。リハーサルで調整し、本番開始前に固定する
// 初期値は「有効メダル枚数制・交換ボーナスなし」。ポイント制をやめれば、従来どおり有効なメダルの枚数で順位が決まる

/** メダルのグレード。発行者（メダルの元の持ち主）の勝ち残り状況で決まる（今持っている人ではない） */
export type MedalGrade = "standard" | "bronze" | "silver" | "gold" | "invalid";

export const GRADE_LABELS: Record<MedalGrade, string> = {
  standard: "STANDARD",
  bronze: "BRONZE",
  silver: "SILVER",
  gold: "GOLD",
  invalid: "INVALID",
};

/**
 * 交換ボーナス（ポイント制のときだけ）。どれも「今持っているメダル」から計算するので、同じメダルを何度交換しても増えない
 * - none：なし
 * - fixed：他人が発行した有効なメダル 1枚につき value 点
 * - multiplier：他人が発行した有効なメダルの価値を value 倍にする（増えた分がボーナス）
 * - collection：違う発行者（自分以外・有効）のメダルを1種類持つごとに value 点
 */
export type BonusKind = "none" | "fixed" | "multiplier" | "collection";

export interface ScoringSettings {
  mode: "count" | "points";
  /** グレードごとの価値（ポイント制のとき）。無効は常に0 */
  grades: { standard: number; bronze: number; silver: number; gold: number };
  bonus: { kind: BonusKind; value: number; /** ボーナスの上限（0 なら上限なし） */ cap: number };
  /** ミッション達成の報酬ポイント（ポイント制のときだけ足す。0 なら称号のみ） */
  missionPoints: number;
  /** 本番用に固定したか（固定中は変更できない） */
  locked: boolean;
}

export const DEFAULT_SCORING: ScoringSettings = {
  mode: "count",
  grades: { standard: 1, bronze: 2, silver: 3, gold: 4 },
  bonus: { kind: "none", value: 1, cap: 10 },
  missionPoints: 0,
  locked: false,
};

/** 1人の得点の内訳（ポイント制のとき） */
export interface ScoreBreakdown {
  /** メダルの価値の合計 */
  base: number;
  /** 交換ボーナス（上限を適用した後） */
  bonus: number;
  /** ミッションの報酬 */
  mission: number;
  total: number;
}
