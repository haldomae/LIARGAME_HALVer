// ルール：右上のルールボタンで見せる文章の書き換え
import type { RuleCommand } from "../../../shared/commands";
import { DEFAULT_RULES } from "../../../shared/rules";
import type { ScreenId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";

const MAX_TITLE_LENGTH = 50;
const MAX_BODY_LENGTH = 3000;

function assertScreen(screen: ScreenId): void {
  if (!Object.hasOwn(DEFAULT_RULES, screen)) throw new GameError(`画面「${screen}」は存在しません`);
}

export function handleRuleCommand(draft: RootState, actor: Actor, cmd: RuleCommand): string {
  requireAdmin(actor);
  assertScreen(cmd.screen);
  switch (cmd.type) {
    case "rules/set": {
      const title = typeof cmd.title === "string" ? cmd.title.trim() : "";
      const body = typeof cmd.body === "string" ? cmd.body.trim() : "";
      if (!title) throw new GameError("ルールの見出しを入力してください");
      if (!body) throw new GameError("ルールの本文を入力してください");
      if (title.length > MAX_TITLE_LENGTH) throw new GameError(`見出しは${MAX_TITLE_LENGTH}文字以内にしてください`);
      if (body.length > MAX_BODY_LENGTH) throw new GameError(`本文は${MAX_BODY_LENGTH}文字以内にしてください`);
      draft.rules[cmd.screen] = { title, body };
      return `「${title}」のルールを変更`;
    }
    case "rules/reset":
      draft.rules[cmd.screen] = { ...DEFAULT_RULES[cmd.screen] };
      return `「${DEFAULT_RULES[cmd.screen].title}」のルールを初期値に戻した`;
  }
}
