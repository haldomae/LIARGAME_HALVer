// 役割ごとの画面データを作る。ここで「その人に見せてよい情報」だけを選ぶ
import type { UserId } from "../../shared/types";
import type { AdminView, PlayerView, PlayerGameView, ScreenGameView, ScreenView } from "../../shared/views";
import { medalEntries, medalRanking, validMedalCount } from "./core/medals";
import { game1 } from "./games/game1";
import { game2 } from "./games/game2";
import { game3 } from "./games/game3";
import type { Session } from "./session";
import type { RootState } from "./state";

function playerGameView(state: RootState, userId: UserId): PlayerGameView {
  switch (state.screen) {
    case "waiting":
      return { screen: "waiting" };
    case "game1":
      return game1.playerView(state, userId);
    case "game2":
      return game2.playerView(state, userId);
    case "game3":
      return game3.playerView(state, userId);
  }
}

function screenGameView(state: RootState): ScreenGameView {
  switch (state.screen) {
    case "waiting":
      return { screen: "waiting" };
    case "game1":
      return game1.screenView(state);
    case "game2":
      return game2.screenView(state);
    case "game3":
      return game3.screenView(state);
  }
}

/** ユーザーが存在しなければ null */
export function buildPlayerView(state: RootState, userId: UserId): PlayerView | null {
  const me = state.users[userId];
  if (!me) return null;
  return {
    role: "player",
    me,
    screen: state.screen,
    medals: medalEntries(state, userId),
    game: playerGameView(state, userId),
  };
}

export function buildScreenView(state: RootState): ScreenView {
  return { role: "screen", screen: state.screen, game: screenGameView(state), medalRanking: medalRanking(state) };
}

export function buildAdminView(session: Session, online: ReadonlySet<UserId>): AdminView {
  const state = session.state;
  return {
    role: "admin",
    screen: state.screen,
    users: state.userOrder.map((id) => ({
      ...state.users[id]!,
      online: online.has(id),
      validMedalCount: validMedalCount(state, id),
    })),
    medals: state.medals,
    game1: game1.adminView(state),
    game2: game2.adminView(state),
    game3: game3.adminView(state),
    logs: session.data.logs.slice(-50).reverse(),
    canUndo: session.canUndo,
  };
}
