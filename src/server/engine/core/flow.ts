// 進行：全員の画面の切り替え
import type { FlowCommand } from "../../../shared/commands";
import { requireAdmin, type Actor } from "../actor";
import type { RootState } from "../state";

const SCREEN_NAMES = { waiting: "待機画面", game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決", final: "最終結果" } as const;

export function handleFlowCommand(draft: RootState, actor: Actor, cmd: FlowCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "flow/setScreen":
      draft.screen = cmd.screen;
      return `画面を「${SCREEN_NAMES[cmd.screen]}」に切り替え`;
  }
}
