// サーバーが持つ状態のすべて。この1つのオブジェクトをJSONとして保存する
import { DEFAULT_RULES, PREVIOUS_DEFAULT_RULES, type RuleText } from "../../shared/rules";
import type { ScreenId, User, UserId } from "../../shared/types";
import type { MedalTradeRecord, NoticeView, PublishedRanking, TimerView } from "../../shared/views";
import { DEFAULT_SCORING, type ScoringSettings } from "../../shared/scoring";
import { DEFAULT_MONEY_FORMAT, type MoneyFormat } from "../../shared/money";
import { createFinalState, type FinalState } from "./core/final";
import { GAME1_PREVIOUS_ROOM_NAMES, createGame1State, type Game1State } from "./games/game1";
import { createGame2State, type Game2State } from "./games/game2";
import { createGame3State, type Game3State } from "./games/game3";

export interface MedalState {
  /** ユーザー作成時に持たせる自分のメダルの枚数 */
  initialCount: number;
  /** holder → owner → 枚数（0枚のものは持たない） */
  holdings: Record<UserId, Record<UserId, number>>;
  /** 管理者が公開した時点のメダルランキング（中継画面にはこれだけを出す）。未公開なら null */
  published: PublishedRanking | null;
  /** 取引・消費の記録（古い順。上限を超えたら古いものから消す） */
  trades: MedalTradeRecord[];
  nextTradeId: number;
  /** メダル取引を締め切ったか（最終集計の前に締め切る。締切後・集計後の取引は例外としてだけ反映できる） */
  tradingClosed: boolean;
}

/** ログイン用の情報（管理画面にだけ送る。参加者・中継画面・操作ログには出さない） */
export interface AuthState {
  /**
   * 参加者（内部の id）→ ログインに使う ID と版。password にはログインに使う ID（運営が決めたもの）を入れる。
   * 版は ID の変更・ログインの無効化で上がり、古い版で発行したログイン（セッション）は使えなくなる
   */
  credentials: Record<UserId, { password: string; version: number }>;
}

export interface RootState {
  /** 状態の形を変えたら上げる（保存データの互換確認用） */
  schemaVersion: 1;
  users: Record<UserId, User>;
  /** 表示順（作成順） */
  userOrder: UserId[];
  medals: MedalState;
  auth: AuthState;
  /** 得点のルール（有効メダル枚数制／ポイント制） */
  scoring: ScoringSettings;
  /** 表示の設定（金額の単位・区切り方） */
  display: { money: MoneyFormat };
  /** タイマー（なければ null） */
  timer: TimerView | null;
  /** 待機・休憩・移動の案内（なければ null） */
  notice: NoticeView | null;
  screen: ScreenId;
  /** 画面ごとのルールの文章（管理者が書き換えられる） */
  rules: Record<ScreenId, RuleText>;
  game1: Game1State;
  game2: Game2State;
  game3: Game3State;
  final: FinalState;
}

export function createInitialState(): RootState {
  return {
    schemaVersion: 1,
    users: {},
    userOrder: [],
    // 初期メダルは1人100枚（2026-12-15 決定。管理画面で変更できる）
    medals: { initialCount: 100, holdings: {}, published: null, trades: [], nextTradeId: 1, tradingClosed: false },
    auth: { credentials: {} },
    scoring: structuredClone(DEFAULT_SCORING),
    display: { money: { ...DEFAULT_MONEY_FORMAT } },
    timer: null,
    notice: null,
    screen: "waiting",
    rules: structuredClone(DEFAULT_RULES),
    game1: createGame1State(),
    game2: createGame2State(),
    game3: createGame3State(),
    final: createFinalState(),
  };
}

export function activeUserIds(state: RootState): UserId[] {
  return state.userOrder.filter((id) => state.users[id]?.status === "active");
}

/** 画面や操作ログに出す名前（名前は重複しないので、名前だけで人を区別できる） */
export function userName(state: RootState, userId: UserId): string {
  return state.users[userId]?.name ?? userId;
}

/** 以前の初期値のまま（書き換えていない）ルールを、今の初期値に置き換える */
function migrateRules(rules: Record<ScreenId, RuleText>): Record<ScreenId, RuleText> {
  const out = { ...rules };
  for (const id of Object.keys(out) as ScreenId[]) {
    const r = out[id];
    if (PREVIOUS_DEFAULT_RULES[id]?.some((p) => p.title === r.title && p.body === r.body)) out[id] = { ...DEFAULT_RULES[id] };
  }
  return out;
}

/**
 * 保存データを今の形にそろえる（読み込み時に使う）
 * 機能の追加で RootState に項目が増えても、古いバージョンで保存したデータを読めるように、
 * 足りない項目を初期値で補う。あるデータはそのまま残す
 * ※ 項目を追加するときは create*State() に初期値を書けば、ここで自動的に補われる
 */
export function normalizeState(saved: unknown): RootState {
  const init = createInitialState();
  // シークレットミッション（missions）は 2026-12-15 に廃止。以前の保存データにあっても読み捨てる
  const s = withoutKey((saved ?? {}) as Partial<RootState>, "missions");
  return {
    ...init,
    ...s,
    medals: { ...init.medals, ...s.medals },
    auth: { credentials: { ...s.auth?.credentials } },
    // 途中退室（left）がなかった頃のデータは、全員在室
    users: Object.fromEntries(Object.entries(s.users ?? {}).map(([id, u]) => [id, { ...u, left: u.left ?? false }])),
    display: { money: { ...init.display.money, ...s.display?.money } },
    scoring: { ...init.scoring, ...withoutKey(s.scoring, "missionPoints"), grades: { ...init.scoring.grades, ...s.scoring?.grades }, bonus: { ...init.scoring.bonus, ...s.scoring?.bonus } },
    rules: migrateRules({ ...init.rules, ...s.rules }),
    game1: {
      ...init.game1,
      // 使い切り（自動で均等に配る）は 2026-12-17 に廃止。以前の設定は読み捨て、使わなかった票の扱いは初期値（消滅）にする
      ...withoutKeys(s.game1, ["autoVotes", "requireAllBallots"]),
      // チームの名前：保存がない、または以前の初期値（331・332・334教室）のままなら、今の初期値（チーム黄・小・花）にする
      roomNames:
        !s.game1?.roomNames || GAME1_PREVIOUS_ROOM_NAMES.some((p) => p.join() === s.game1!.roomNames!.join()) ? init.game1.roomNames : s.game1.roomNames,
      // 発表の操作がなかった頃は、勝者の確定と同時に公開していた。確定済みのデータは発表済みとして扱う
      announced: s.game1?.announced ?? s.game1?.phase === "finished",
      // 取り消し用の記録がない（この機能より前の）発表は取り消せない
      announcement: s.game1?.announcement ?? null,
    },
    game2: normalizeGame2(init.game2, s.game2),
    game3: {
      ...init.game3,
      ...withoutKey(s.game3, "totalTurns"),
      // 再投票の回数の項目がなかった頃は、再投票中なら1回使ったことにする
      revotesUsed: s.game3?.revotesUsed ?? (s.game3?.revote ? 1 : 0),
      // 「確定したか」の項目がなかった頃は、勝ち残りがいれば確定済み
      settled: s.game3?.settled ?? (s.game3?.phase === "finished" && (s.game3?.survivors?.length ?? 0) > 0),
    },
    // 最終結果は総合ランキング方式（2026-12-17）。以前の TOP5 方式で保存したデータ（published がない）だけを読み捨て、
    // 集計は取り消した状態にする（集計し直してもらう）。今の形のデータはそのまま残す
    final: s.final && "published" in s.final ? { frozen: s.final.frozen ?? null, frozenAt: s.final.frozenAt ?? null, published: !!s.final.published } : init.final,
  };
}

/** オブジェクトから複数の項目を除く */
function withoutKeys<T extends object | undefined>(o: T, keys: string[]): T {
  return keys.reduce((acc, k) => withoutKey(acc, k), o);
}

/** オブジェクトから1つの項目を除く（以前の形の保存データにだけある項目を消すため） */
function withoutKey<T extends object | undefined>(o: T, key: string): T {
  if (!o) return o;
  const { [key]: _removed, ...rest } = o as Record<string, unknown>;
  return rest as T;
}

/**
 * 密輸ゲームの保存データをそろえる
 * 以前は「通常戦の対戦数」（両チーム合計）で進めていた。対戦を記録済みのデータは、その半分をターン数として引き継ぐ
 */
function normalizeGame2(init: RootState["game2"], saved: Partial<RootState["game2"]> | undefined): RootState["game2"] {
  const oldSettings = (saved?.settings ?? {}) as Partial<RootState["game2"]["settings"]> & { regularBattles?: number };
  const { regularBattles, ...settings } = oldSettings;
  const inherited = (saved?.battles?.length ?? 0) > 0 && regularBattles ? Math.ceil(regularBattles / 2) : 0;
  return { ...init, ...saved, settings: { ...init.settings, ...settings }, totalTurns: saved?.totalTurns ?? inherited };
}
