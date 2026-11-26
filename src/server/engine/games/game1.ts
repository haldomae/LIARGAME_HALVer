// ゲーム1：英雄ゲーム
// TODO: 未実装。docs/requirements.md の「ゲーム1」と、見本の game2.ts を参考に実装する
import type {
  Game1AdminView,
  Game1Command,
  Game1Phase,
  Game1PlayerView,
  Game1ScreenView,
} from "../../../shared/games/game1";
import { requireAdmin } from "../actor";
import type { GameModule } from "./types";

export interface Game1State {
  phase: Game1Phase;
  turn: number;
}

export function createGame1State(): Game1State {
  return { phase: "setup", turn: 0 };
}

export const game1: GameModule<Game1Command, Game1PlayerView, Game1ScreenView, Game1AdminView> = {
  handle(draft, actor, cmd) {
    switch (cmd.type) {
      case "game1/setPhase":
        requireAdmin(actor);
        draft.game1.phase = cmd.phase;
        return `英雄ゲームのフェーズを ${cmd.phase} に変更`;
    }
  },
  playerView(state) {
    return { screen: "game1", phase: state.game1.phase, turn: state.game1.turn };
  },
  screenView(state) {
    return { screen: "game1", phase: state.game1.phase, turn: state.game1.turn };
  },
  adminView(state) {
    return { phase: state.game1.phase, turn: state.game1.turn };
  },
};
