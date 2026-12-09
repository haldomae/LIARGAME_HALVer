// コマンドを担当モジュールへ振り分ける
import type { Command } from "../../shared/commands";
import type { Actor } from "./actor";
import { handleFinalCommand } from "./core/final";
import { handleFlowCommand } from "./core/flow";
import { handleMedalCommand } from "./core/medals";
import { handleRuleCommand } from "./core/rules";
import { handleMissionCommand } from "./core/missions";
import { handleScoringCommand } from "./core/scoring";
import { handleUserCommand } from "./core/users";
import { GameError } from "./errors";
import { game1, lockGame1Announcement } from "./games/game1";
import { game2 } from "./games/game2";
import { game3 } from "./games/game3";
import type { RootState } from "./state";

type Without<T, K extends string> = T extends { type: K } ? never : T;

/** draft を書き換え、操作ログ用の要約を返す。admin/undo は Session が扱う */
export function applyCommand(draft: RootState, actor: Actor, cmd: Without<Command, "admin/undo">): string {
  const summary = dispatchCommand(draft, actor, cmd);
  // 次のゲーム（密輸ゲーム・少数決・最終結果）の画面に切り替えたり、そのゲームを操作したりしたら、
  // 英雄ゲームの発表は取り消せなくする（取り消すと、次のゲームの前提の敗退状態が変わってしまうため）
  const category = cmd.type.split("/")[0];
  const toNextGame = cmd.type === "flow/setScreen" && ["game2", "game3", "final"].includes(cmd.screen);
  if (toNextGame || (actor.role === "admin" && (category === "game2" || category === "game3" || category === "final"))) {
    lockGame1Announcement(draft);
  }
  return summary;
}

function dispatchCommand(draft: RootState, actor: Actor, cmd: Without<Command, "admin/undo">): string {
  const category = cmd.type.split("/")[0];
  switch (category) {
    case "user":
      return handleUserCommand(draft, actor, cmd as Parameters<typeof handleUserCommand>[2]);
    case "medal":
      return handleMedalCommand(draft, actor, cmd as Parameters<typeof handleMedalCommand>[2]);
    case "flow":
      return handleFlowCommand(draft, actor, cmd as Parameters<typeof handleFlowCommand>[2]);
    case "final":
      return handleFinalCommand(draft, actor, cmd as Parameters<typeof handleFinalCommand>[2]);
    case "rules":
      return handleRuleCommand(draft, actor, cmd as Parameters<typeof handleRuleCommand>[2]);
    case "missions":
      return handleMissionCommand(draft, actor, cmd as Parameters<typeof handleMissionCommand>[2]);
    case "scoring":
      return handleScoringCommand(draft, actor, cmd as Parameters<typeof handleScoringCommand>[2]);
    case "game1":
      return game1.handle(draft, actor, cmd as Parameters<typeof game1.handle>[2]);
    case "game2":
      return game2.handle(draft, actor, cmd as Parameters<typeof game2.handle>[2]);
    case "game3":
      return game3.handle(draft, actor, cmd as Parameters<typeof game3.handle>[2]);
    default:
      throw new GameError(`不明なコマンドです: ${cmd.type}`);
  }
}
