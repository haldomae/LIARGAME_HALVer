// リセット：ゲーム・ユーザーのデータを初期状態に戻す
// ※ 操作ログと全体のリセット、取り消し用の履歴の消去は Session が行う（状態の外にあるため）
import type { ResetCommand } from "../../../shared/commands";
import type { GameId } from "../../../shared/types";
import { GameError } from "../errors";
import { createGame1State } from "../games/game1";
import { createGame2State } from "../games/game2";
import { createGame3State } from "../games/game3";
import type { RootState } from "../state";
import { createFinalState } from "./final";

const GAME_NAMES: Record<GameId, string> = { game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決" };

function resetGame(draft: RootState, game: GameId): void {
  switch (game) {
    case "game1":
      draft.game1 = createGame1State();
      return;
    case "game2":
      draft.game2 = createGame2State();
      return;
    case "game3":
      draft.game3 = createGame3State();
      return;
  }
}

/** reset/game と reset/users を draft に反映し、操作ログ用の要約を返す */
export function applyStateReset(draft: RootState, cmd: Extract<ResetCommand, { type: "reset/game" | "reset/users" }>): string {
  switch (cmd.type) {
    case "reset/game":
      if (!Object.hasOwn(GAME_NAMES, cmd.game)) throw new GameError(`ゲーム「${cmd.game}」は存在しません`);
      // 敗退・有効の状態は変えない（必要ならユーザーの画面で復活させる）
      resetGame(draft, cmd.game);
      return `${GAME_NAMES[cmd.game]}のデータをリセット`;
    case "reset/users": {
      const count = draft.userOrder.length;
      draft.users = {};
      draft.userOrder = [];
      draft.medals.holdings = {};
      // 公開したランキングにも名前が入っているので消す
      draft.medals.published = null;
      // ミッションの割り当て・達成も消す（お題と ON/OFF は残す）
      draft.missions.assignments = {};
      draft.missions.achievements = {};
      // 消えた人がゲームに残らないように、ゲームと最終結果のデータも消す（ルール・初期枚数・今の画面は残す）
      for (const game of Object.keys(GAME_NAMES) as GameId[]) resetGame(draft, game);
      draft.final = createFinalState();
      return `ユーザーの登録状況をリセット（${count} 人を削除。メダル・全ゲーム・最終結果のデータも削除）`;
    }
  }
}
