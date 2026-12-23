// ゲーム2：密輸ゲーム の共有型（コマンドと画面データ）
import type { UserId } from "../types";

export type Game2GroupNo = 0 | 1;
/**
 * チームの名前（2026-12-18：A・B グループから「南の国」「北の国」に変更）。
 * 番号は保存データと同じ（0 = 南の国〈青〉、1 = 北の国〈赤〉）。表示の色は番号で決まる
 */
export const GAME2_TEAM_NAMES = ["南の国", "北の国"] as const;
/** 短い呼び方（人数・回数の表示用） */
export const GAME2_TEAM_SHORT = ["南", "北"] as const;
/** 画面に並べる順（北の国を先・左に出す。保存データの番号は変えない） */
export const GAME2_DISPLAY_ORDER: readonly Game2GroupNo[] = [1, 0];
/** 北の国が先になるように並べ替える（表示用） */
export function northFirst<T extends { no: Game2GroupNo }>(groups: readonly T[]): T[] {
  return GAME2_DISPLAY_ORDER.map((no) => groups.find((g) => g.no === no)).filter((g): g is T => !!g);
}
export type Game2AmountKind = "cash" | "smuggled"; // 所持金 / 密輸額
export type Game2Phase = "setup" | "playing" | "finished";

export type Game2Command =
  /** ゲーム1の勝者（有効なユーザー）を2グループに自動で振り分ける */
  | { type: "game2/autoAssign" }
  /** 1人のグループを手動で変更する（null で外す） */
  | { type: "game2/assign"; userId: UserId; group: Game2GroupNo | null }
  /** 金額を指定の値にする */
  | { type: "game2/setAmount"; group: Game2GroupNo; kind: Game2AmountKind; amount: number }
  /** 金額を増減する */
  | { type: "game2/addAmount"; group: Game2GroupNo; kind: Game2AmountKind; delta: number }
  /** 密輸成功：相手グループの所持金から amount を減らし、密輸したグループの密輸額に足す（対戦の記録には残らない直接操作） */
  | { type: "game2/smuggle"; group: Game2GroupNo; amount: number }
  /** ルールを設定する（金額は円単位）。リハーサルで決める値も、ここで変えられる */
  | { type: "game2/setRules"; rules: Game2Rules }
  /** 両グループの所持金を初期資金に戻し、密輸額を0にする（対戦の記録も消す） */
  | { type: "game2/resetCash" }
  /**
   * 1回の対戦を記録する（原作ルール。結果とお金の動きはサーバーが計算する）
   * - パス：トランクの中身が密輸成功（相手の所持金 → 密輸した側の密輸額）
   * - ダウトで宣言額 ≧ 中身（中身あり）：検査成功。中身は密輸した側の所持金 → 検査した側の所持金
   * - ダウトで宣言額 ＜ 中身：密輸成功＋検査した側が宣言額×割合を払う
   * - 空のトランクにダウト：検査した側が宣言額×割合を払う
   */
  | { type: "game2/recordBattle"; battle: Game2BattleInput }
  /** ターン数を設定する（1以上。開始前に決める）。1ターン＝両チームが1回ずつ密輸する。未設定では対戦を記録できず、各チームはターン数を超えて密輸できない */
  | { type: "game2/setTotalTurns"; count: number }
  /** 1チームの人数の目安を設定する（自動の振り分けと人数の確認に使う。0 は全員を半分ずつ） */
  | { type: "game2/setTeamSize"; count: number }
  /** 延長戦を追加する（両チームが設定した回数を終え、同点のときなど。各チーム1回ずつ増える） */
  | { type: "game2/addOvertime" }
  | { type: "game2/setPhase"; phase: Game2Phase }
  /** 勝利グループを確定し、負けたグループを敗退にする */
  | { type: "game2/settle"; winner: Game2GroupNo };

export interface Game2Member {
  id: UserId;
  name: string;
}

/**
 * 対戦の結果
 * smuggled = 密輸成功 / caught = 検査成功 / empty = 空のトランクでパス（お金は動かない） / falseDoubt = 空のトランクにダウト（検査した側が払う）
 */
export type Game2BattleResult = "smuggled" | "caught" | "empty" | "falseDoubt";

/** 密輸ゲームのルール（金額は円） */
export interface Game2Rules {
  initialCash: number;
  /** トランクに入れられる上限（1回の密輸の上限） */
  maxSmuggle: number;
  /** ダウトが外れたとき（宣言額 ＜ 中身・空のトランク）に、検査した側が払う割合（宣言額の何％。原作は 50） */
  penaltyRate: number;
  /** その支払いの入れ先（密輸した側の「密輸額」か「所持金」） */
  penaltyTo: "smuggled" | "cash";
}

/** 対戦の入力（管理画面） */
export interface Game2BattleInput {
  /** 密輸した側 */
  attacker: Game2GroupNo;
  /** 密輸役・検査役の参加者（分からなければ null） */
  smuggler: UserId | null;
  inspector: UserId | null;
  /** トランクの中身（0円も可） */
  trunk: number;
  decision: "pass" | "doubt";
  /** ダウトの宣言額（パスのときは 0） */
  declared: number;
}

/**
 * 直近の出来事（演出用。no は記録のたびに1増える）
 * kind が caught のときは検査成功（group は密輸した側。検査したのは相手グループ）。古いデータには kind がない（＝密輸成功）
 */
export interface Game2SmuggleEvent {
  no: number;
  group: Game2GroupNo;
  groupName: string;
  amount: number;
  kind?: Game2BattleResult;
  /** ダウトが外れて検査した側が払った金額 */
  penalty?: number;
}

/** 1回の対戦の記録（結果が出た後に運営が入力するので、全員に見せてよい） */
export interface Game2Battle {
  /** 第何戦か（1から） */
  no: number;
  attacker: Game2GroupNo;
  result: Game2BattleResult;
  /** トランクの中身として動いた金額（密輸成功・検査成功。それ以外は 0） */
  amount: number;
  /** ダウトが外れて検査した側が払った金額（なければ 0） */
  penalty: number;
  /** 何ターン目の対戦か（密輸した側の、何回目の密輸か） */
  turn: number;
  decision?: "pass" | "doubt";
  declared?: number;
  /** 密輸役・検査役の名前（記録していれば） */
  smugglerName?: string | null;
  inspectorName?: string | null;
}

/** 個人の記録（密輸役・検査役） */
export interface Game2PersonStats {
  id: UserId;
  name: string;
  group: Game2GroupNo | null;
  /** 密輸役：担当回数・成功回数・密輸に成功した金額・検査で取られた金額 */
  smuggleCount: number;
  smuggleSuccess: number;
  smuggledAmount: number;
  lostAmount: number;
  /** 検査役：担当回数・成功回数・検査で取った金額・ダウトが外れて払った金額 */
  inspectCount: number;
  inspectSuccess: number;
  gainedAmount: number;
  penaltyPaid: number;
}

/** 対戦の進み具合（全員に見せてよい） */
export interface Game2BattleProgress {
  /** ターン数（0 は未設定）。1ターン＝両チームが1回ずつ密輸する */
  totalTurns: number;
  /** 全体の回戦数（＝ターン数×2。例：全24回戦） */
  totalBattles: number;
  /** 次に記録する対戦が、全体で何回戦目か（すべて終わっていれば totalBattles） */
  nextBattle: number;
  /** 延長戦として追加したターン数 */
  overtime: number;
  /** 今のターン（両チームの密輸の回数の多いほう。対戦の前は 0） */
  turn: number;
  /** 1回の密輸の上限（円） */
  maxSmuggle: number;
  /** 記録した対戦数（両チーム合計） */
  total: number;
  /** グループごとの密輸した回数 */
  counts: [number, number];
  /** 直近の対戦（新しい順。最大30件） */
  recent: Game2Battle[];
}

export interface Game2GroupView {
  no: Game2GroupNo;
  name: string;
  cash: number;
  smuggled: number;
  /** 最終資金（所持金＋密輸額）。勝敗はこの金額で比べる */
  total: number;
  members: Game2Member[];
}

/** プレイヤー画面用。金額は全員に見せてよい情報 */
export interface Game2PlayerView {
  screen: "game2";
  phase: Game2Phase;
  myGroup: Game2GroupNo | null;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  battles: Game2BattleProgress;
  /** 自分の記録（グループに入っていなければ null） */
  myStats: Game2PersonStats | null;
}

export interface Game2ScreenView {
  screen: "game2";
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  battles: Game2BattleProgress;
}

export interface Game2AdminView {
  phase: Game2Phase;
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  battles: Game2BattleProgress;
  /** 初期資金（円） */
  initialCash: number;
  rules: Game2Rules;
  /** 個人の記録（グループに入っている人。役割をまだ担当していない人も含む） */
  people: Game2PersonStats[];
  /** 1チームの人数の目安（0 は全員を半分ずつ） */
  teamSize: number;
  /** どちらのグループにも入っていない勝ち残りの人（途中退室を除く） */
  unassigned: UserId[];
  /** グループに入っている敗退者・途中退室者（対戦に出られない人） */
  inactiveMembers: UserId[];
  /** 最終資金（所持金＋密輸額）が多いグループ。同点・対戦前は null */
  leader: Game2GroupNo | null;
}

/**
 * 対戦の判定（原作ルール）。サーバーの計算と、管理画面の確認表示の両方で使う
 * - パス：中身があれば密輸成功（amount＝中身）、空なら何も起きない
 * - ダウトで中身が空：ダウトが外れ、検査した側が宣言額×割合を払う
 * - ダウトで宣言額 ≧ 中身：検査成功（amount＝中身。密輸した側から検査した側へ）
 * - ダウトで宣言額 ＜ 中身：密輸成功（amount＝中身）、さらに検査した側が宣言額×割合を払う
 */
export function judgeBattle(trunk: number, decision: "pass" | "doubt", declared: number, penaltyRate: number): { result: Game2BattleResult; amount: number; penalty: number } {
  const pay = Math.round((declared * penaltyRate) / 100);
  if (decision === "pass") return trunk > 0 ? { result: "smuggled", amount: trunk, penalty: 0 } : { result: "empty", amount: 0, penalty: 0 };
  if (trunk === 0) return { result: "falseDoubt", amount: 0, penalty: pay };
  if (declared >= trunk) return { result: "caught", amount: trunk, penalty: 0 };
  return { result: "smuggled", amount: trunk, penalty: pay };
}
