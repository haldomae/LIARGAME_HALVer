// サーバーが持つ状態のすべて。この1つのオブジェクトをJSONとして保存する
import type { ScreenId, User, UserId } from "../../shared/types";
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
  medals: MedalState;
  screen: ScreenId;
  game1: Game1State;
  game2: Game2State;
  game3: Game3State;
}

export function createInitialState(): RootState {
  return {
    schemaVersion: 1,
    users: {},
    userOrder: [],
    medals: { initialCount: 10, holdings: {} },
    screen: "waiting",
    game1: createGame1State(),
    game2: createGame2State(),
    game3: createGame3State(),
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
