// サーバーが持つ状態のすべて。この1つのオブジェクトをJSONとして保存する
import { DEFAULT_RULES, PREVIOUS_DEFAULT_RULES, type RuleText } from "../../shared/rules";
import type { AvatarRef, ScreenId, User, UserId } from "../../shared/types";
import { createFinalState, type FinalState } from "./core/final";
import { createGame1State, type Game1State } from "./games/game1";
import { createGame2State, type Game2State } from "./games/game2";
import { createGame3State, type Game3State } from "./games/game3";

export interface MedalState {
  /** ユーザー作成時に持たせる自分のメダルの枚数 */
  initialCount: number;
  /** holder → owner → 枚数（0枚のものは持たない） */
  holdings: Record<UserId, Record<UserId, number>>;
}

export interface RootState {
  /** 状態の形を変えたら上げる（保存データの互換確認用） */
  schemaVersion: 1;
  users: Record<UserId, User>;
  /** 表示順（作成順） */
  userOrder: UserId[];
  /** 次に作成するユーザーに付ける、自動生成のアバターの番号（削除しても使い回さない） */
  nextAvatarSeed: number;
  medals: MedalState;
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
    nextAvatarSeed: 0,
    medals: { initialCount: 10, holdings: {} },
    screen: "waiting",
    rules: structuredClone(DEFAULT_RULES),
    game1: createGame1State(),
    game2: createGame2State(),
    game3: createGame3State(),
    final: createFinalState(),
  };
}

export function getUser(state: RootState, userId: UserId): User | undefined {
  return state.users[userId];
}

export function activeUserIds(state: RootState): UserId[] {
  return state.userOrder.filter((id) => state.users[id]?.status === "active");
}

/** 画面や操作ログに出す名前（名前は重複しないので、名前だけで人を区別できる） */
export function userName(state: RootState, userId: UserId): string {
  return state.users[userId]?.name ?? userId;
}

/** 画面に出すアバター（削除済みのユーザーなら、IDから決まる番号の自動生成アバター） */
export function avatarOf(state: RootState, userId: UserId): AvatarRef {
  const a = state.users[userId]?.avatar;
  if (a) return a;
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { seed: h, photo: null };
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
 * アバターの番号がないユーザー（この機能より前に作成したユーザー）に、作成順で重複しない番号を付ける
 * 番号は保存されるので、一度付いたら変わらない
 */
function migrateUsers(users: Record<UserId, User>, order: UserId[], savedNext: number | undefined): { users: Record<UserId, User>; nextAvatarSeed: number } {
  const out: Record<UserId, User> = {};
  let next = Math.max(savedNext ?? 0, ...Object.values(users).map((u) => (u.avatar ? u.avatar.seed + 1 : 0)));
  const ids = [...order.filter((id) => users[id]), ...Object.keys(users).filter((id) => !order.includes(id))];
  for (const id of ids) {
    const u = users[id]!;
    out[id] = u.avatar ? u : { ...u, avatar: { seed: next++, photo: null } };
  }
  return { users: out, nextAvatarSeed: next };
}

/**
 * 保存データを今の形にそろえる（読み込み時に使う）
 * 機能の追加で RootState に項目が増えても、古いバージョンで保存したデータを読めるように、
 * 足りない項目を初期値で補う。あるデータはそのまま残す
 * ※ 項目を追加するときは create*State() に初期値を書けば、ここで自動的に補われる
 */
export function normalizeState(saved: unknown): RootState {
  const init = createInitialState();
  const s = (saved ?? {}) as Partial<RootState>;
  return {
    ...init,
    ...s,
    ...migrateUsers(s.users ?? {}, s.userOrder ?? [], s.nextAvatarSeed),
    medals: { ...init.medals, ...s.medals },
    rules: migrateRules({ ...init.rules, ...s.rules }),
    game1: {
      ...init.game1,
      ...s.game1,
      // 発表の操作がなかった頃は、勝者の確定と同時に公開していた。確定済みのデータは発表済みとして扱う
      announced: s.game1?.announced ?? s.game1?.phase === "finished",
      // 取り消し用の記録がない（この機能より前の）発表は取り消せない
      announcement: s.game1?.announcement ?? null,
    },
    game2: { ...init.game2, ...s.game2 },
    game3: { ...init.game3, ...s.game3 },
    final: {
      ...init.final,
      ...s.final,
      // 同じく、確定済みの最終的な勝者は発表済みとして扱う
      announced: s.final?.announced ?? (s.final?.winners?.length ?? 0) > 0,
    },
  };
}
