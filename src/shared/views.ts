// サーバーから役割ごとに送られる「画面に必要なデータ」
// 画面（フロント）はこのデータを描画するだけにする。ゲームの判定はサーバーで行う
import type { FinalAdminView, FinalPlayerView, FinalScreenView } from "./final";
import type { RuleText } from "./rules";
import type { MoneyFormat } from "./money";
import type { MedalGrade, ScoreBreakdown, ScoringSettings } from "./scoring";
import type { LogEntry, ScreenId, User, UserId } from "./types";
import type { Game1AdminView, Game1PlayerView, Game1ScreenView } from "./games/game1";
import type { Game2AdminView, Game2PlayerView, Game2ScreenView } from "./games/game2";
import type { Game3AdminView, Game3PlayerView, Game3ScreenView } from "./games/game3";

/** メダル1種類ぶんの保有情報 */
export interface MedalEntry {
  ownerId: UserId;
  ownerName: string;
  count: number;
  /** 持ち主が敗退していれば false（グレーアウト表示） */
  valid: boolean;
  /** グレード（ポイント制のときだけ。発行者の発表済みの勝ち残り状況で決まる） */
  grade?: MedalGrade;
  /** 1枚の価値（ポイント制のときだけ） */
  value?: number;
}

export interface WaitingView {
  screen: "waiting";
  /** 直近のゲーム結果（中継画面の待機画面だけに入れる。発表済みの情報だけ） */
  recap?: WaitingRecap;
}

/** 待機画面に出す、発表済みのゲーム結果 */
export interface WaitingRecap {
  /** 英雄ゲーム（勝者を発表した後だけ）：部屋ごとの勝ち残りの人数 */
  game1: { rooms: { name: string; winners: number }[]; total: number } | null;
  /** 密輸ゲーム（勝利チームを確定した後だけ） */
  game2: { winnerName: string; groups: { name: string; total: number; members: number }[] } | null;
  /** 少数決（勝ち残りを確定した後だけ） */
  game3: { survivors: string[] } | null;
}

/**
 * タイマー（全員に同じものを送る）。残り時間は各画面で計算する
 * - 動いている：endsAt（サーバーの時刻）まで
 * - 一時停止中：remainingMs のまま止まっている
 */
export interface TimerView {
  label: string;
  /** 設定した長さ（延長を含む） */
  durationMs: number;
  /** 動いているときの終了時刻（サーバーの時刻。一時停止中は null） */
  endsAt: number | null;
  /** 一時停止中の残り時間（動いているときは null） */
  remainingMs: number | null;
}

/** 待機・休憩・移動の案内 */
export interface NoticeView {
  kind: "waiting" | "break" | "move";
  title: string;
  body: string;
  next: string;
  startAt: string;
}

export type PlayerGameView = WaitingView | Game1PlayerView | Game2PlayerView | Game3PlayerView | FinalPlayerView;
export type ScreenGameView = WaitingView | Game1ScreenView | Game2ScreenView | Game3ScreenView | FinalScreenView;

/** 自分の保有メダルのまとめ */
export interface MedalSummary {
  /** 有効なメダル（勝ち残っている人名義）の枚数 */
  validCount: number;
  /** 無効なメダル（敗退者名義）の枚数 */
  invalidCount: number;
  /** 今の得点（有効メダル枚数制では 有効な枚数 × 1枚のポイント） */
  score: number;
  /** 有効メダル枚数制のときの1枚のポイント（ポイント制では null） */
  pointsPerMedal: number | null;
}

export interface PlayerView {
  role: "player";
  me: User;
  screen: ScreenId;
  /** 右上ボタンで見るメダル一覧（0枚の種類は含めない） */
  medals: MedalEntry[];
  /** 自分の得点の内訳（ポイント制のときだけ。枚数制では null） */
  score: ScoreBreakdown | null;
  /** 保有メダルのまとめ（固定メニューのメダル表示に使う） */
  medalSummary: MedalSummary;
  /** 金額の表示形式 */
  money: MoneyFormat;
  /** 右上ボタンで見る、今の画面のルール */
  rule: RuleText;
  game: PlayerGameView;
  timer: TimerView | null;
  notice: NoticeView | null;
}

/** メダルランキング（管理者が公開した時点のもの） */
export interface MedalRankingEntry {
  userId: UserId;
  name: string;
  /** 順位（同点は同順位） */
  rank: number;
  /** 持っている有効なメダルの枚数 */
  validCount: number;
  /** 得点（有効メダル枚数制では validCount と同じ） */
  score: number;
}

/** 公開したメダルランキング（未公開なら null） */
export interface PublishedRanking {
  at: number;
  entries: MedalRankingEntry[];
}

export interface ScreenView {
  role: "screen";
  screen: ScreenId;
  game: ScreenGameView;
  rule: RuleText;
  /** 金額の表示形式 */
  money: MoneyFormat;
  /** 管理者が公開した時点のメダルランキング（リアルタイムの順位は送らない）。未公開、または待機画面以外では null（通信量を減らすため） */
  medalRanking: PublishedRanking | null;
  timer: TimerView | null;
  notice: NoticeView | null;
}

export interface AdminUserRow extends User {
  online: boolean;
  /** 保有している有効なメダルの合計 */
  validMedalCount: number;
  /** 保有している無効なメダルの合計 */
  invalidMedalCount: number;
  /** ログインに使う ID（運営が決める。管理画面にだけ送る。未設定なら null） */
  loginId: string | null;
}

/** メダル1名義ぶんの移動（取引・消費の明細） */
export interface MedalItem {
  owner: UserId;
  count: number;
}

/**
 * メダルの取引・消費の記録（管理画面だけに送る）
 * trade：a → b に aGives、b → a に bGives を同時に移動（片方だけなら譲渡、両方なら交換）
 * consume：a の保有メダルから aGives を消費（公式アイテムとの交換など。消費したメダルは得点の対象外になる）
 */
export interface MedalTradeRecord {
  id: number;
  at: number;
  kind: "trade" | "consume";
  a: UserId;
  b: UserId | null;
  aGives: MedalItem[];
  bGives: MedalItem[];
  /** メモ（チケットの番号・アイテム名など） */
  note: string;
  operator: string | null;
  /** 密輸ゲーム中などの制限を、運営の判断で例外として通したか */
  exception: boolean;
  /** この記録を取り消した記録の番号（取り消していなければ null） */
  revertedBy: number | null;
  /** 取り消しの記録なら、取り消した元の記録の番号 */
  revertOf: number | null;
}

export interface AdminView {
  role: "admin";
  screen: ScreenId;
  users: AdminUserRow[];
  medals: {
    initialCount: number;
    /** holder → owner → 枚数 */
    holdings: Record<UserId, Record<UserId, number>>;
    /** 公開中のメダルランキング（非公開なら null） */
    published: PublishedRanking | null;
    /** 取引・消費の記録（古い順） */
    trades: MedalTradeRecord[];
    nextTradeId: number;
    /** メダル取引を締め切ったか */
    tradingClosed: boolean;
  };
  game1: Game1AdminView;
  game2: Game2AdminView;
  game3: Game3AdminView;
  /** 最終結果（勝者の候補と、確定した勝者） */
  final: FinalAdminView;
  /** 画面ごとのルールの文章（default は初期値。変更されているか見分けるため） */
  rules: Record<ScreenId, RuleText & { edited: boolean }>;
  logs: LogEntry[];
  canUndo: boolean;
  /** 得点のルール */
  scoring: ScoringSettings;
  /** 表示の設定（金額の単位・区切り方） */
  display: { money: MoneyFormat };
  /** 「取り消す」で戻る操作（確認ダイアログに出す）。取り消せないときは null */
  undoTarget: LogEntry | null;
  /** 管理画面を開いている操作者の名前（同じ名前は1つにまとめる。名前のない接続は「名前なし」） */
  operators: string[];
  timer: TimerView | null;
  notice: NoticeView | null;
}

export type View = PlayerView | ScreenView | AdminView;
