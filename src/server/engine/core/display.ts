// 表示の設定（金額の単位・区切り方）。表示だけを変え、保存する金額や計算は変えない
import type { DisplayCommand } from "../../../shared/commands";
import { MONEY_UNIT_MAX, formatYen } from "../../../shared/money";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";

export function handleDisplayCommand(draft: RootState, actor: Actor, cmd: DisplayCommand): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "display/setMoney": {
      const f = cmd.format;
      if (!f || (f.style !== "oku" && f.style !== "comma")) throw new GameError("金額の区切り方を選んでください");
      const unit = typeof f.unit === "string" ? f.unit.trim() : "";
      if (unit.length > MONEY_UNIT_MAX) throw new GameError(`単位は${MONEY_UNIT_MAX}文字以内にしてください`);
      // 数字や「億」「万」が入ると、金額と見分けられなくなる
      if (/[0-9０-９億万,，.\-−]/.test(unit)) throw new GameError("単位に数字・「億」「万」・記号は使えません");
      draft.display.money = { unit, style: f.style };
      return `金額の表示を「${formatYen(850_000_000, draft.display.money)}」の形に変更`;
    }
  }
}
