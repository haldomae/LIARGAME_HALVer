// ゲーム3：少数決
// TODO: 未実装。docs/requirements.md の「ゲーム3」と、見本の game2.ts を参考に実装する
import type {
  Game3AdminView,
  Game3Command,
  Game3Phase,
  Game3PlayerView,
  Game3ScreenView,
} from "../../../shared/games/game3";
import { requireAdmin } from "../actor";
import type { GameModule } from "./types";

export interface Game3State {
  phase: Game3Phase;
  turn: number;
}

export function createGame3State(): Game3State {
  return { phase: "setup", turn: 0 };
}

export const game3: GameModule<Game3Command, Game3PlayerView, Game3ScreenView, Game3AdminView> = {
  handle(draft, actor, cmd) {
    switch (cmd.type) {
      case "game3/setPhase":
        requireAdmin(actor);
        draft.game3.phase = cmd.phase;
        return `少数決のフェーズを ${cmd.phase} に変更`;
    }
  },
  playerView(state) {
    return { screen: "game3", phase: state.game3.phase, turn: state.game3.turn };
  },
  screenView(state) {
    return { screen: "game3", phase: state.game3.phase, turn: state.game3.turn };
  },
  adminView(state) {
    return { phase: state.game3.phase, turn: state.game3.turn };
  },
};
