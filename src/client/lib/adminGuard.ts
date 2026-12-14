// 管理画面の誤操作・二重処理の防止（画面のデザインを差し替えても残す）
// - 影響の大きい操作は、内容を文章にして確認ダイアログを出す（confirmMessage）
// - 同じ操作が短い間に2回送られたら、2回目を止める（DuplicateGuard）。ボタンの連打や、2人の管理者の同時操作を防ぐ
import { DUPLICATE_WINDOW, REPEATABLE_COMMANDS, type Command } from "../../shared/commands";
import { GAME3_END_THRESHOLD } from "../../shared/games/game3";
import { formatYen } from "../../shared/money";
import type { ScreenId } from "../../shared/types";
import type { AdminView } from "../../shared/views";

const SCREEN_LABELS: Record<ScreenId, string> = { waiting: "待機画面", game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決", final: "最終結果" };

/**
 * 確認ダイアログに出す文章。確認が要らない操作は null
 * （勝者の確定・発表・リセットなど、ボタン側ですでに確認している操作はここに入れない）
 */
export function confirmMessage(cmd: Command, view: AdminView): string | null {
  const name = (id: string) => view.users.find((u) => u.id === id)?.name ?? id;
  const group = (no: number) => view.game2.groups.find((g) => g.no === no)?.name ?? `グループ${no + 1}`;
  switch (cmd.type) {
    case "flow/setScreen":
      if (cmd.screen === view.screen) return null;
      return `参加者全員の画面を「${SCREEN_LABELS[cmd.screen]}」に切り替えます。`;
    case "user/setStatus":
      return cmd.status === "eliminated" ? `${name(cmd.userId)} を敗退にします。` : `${name(cmd.userId)} を復活させ、有効に戻します。`;
    case "medal/setInitialCount":
      return `メダルの初期枚数を ${cmd.count} 枚にします（これから作成するユーザーに適用）。`;
    case "medal/transfer":
      // 相手を選んでいないなど、入力が足りないときは確認せずに送る（サーバーが理由を返す）
      if (!cmd.from || !cmd.to || !cmd.owner) return null;
      return `${name(cmd.from)} が持っている「${name(cmd.owner)} のメダル」${cmd.count} 枚を、${name(cmd.to)} に移動します。`;
    case "medal/exchange":
      if (!cmd.a || !cmd.b || !cmd.aGives.owner || !cmd.bGives.owner) return null;
      return (
        `${name(cmd.a)} と ${name(cmd.b)} の間でメダルを交換します。\n` +
        `・${name(cmd.a)} → ${name(cmd.b)}：「${name(cmd.aGives.owner)} のメダル」${cmd.aGives.count} 枚\n` +
        `・${name(cmd.b)} → ${name(cmd.a)}：「${name(cmd.bGives.owner)} のメダル」${cmd.bGives.count} 枚`
      );
    case "game1/startTurn":
      return `英雄ゲーム ターン${view.game1.turn + 1} の投票を開始します。`;
    case "game1/close":
      return `英雄ゲーム ターン${view.game1.turn} の投票を締め切ります。締め切った後は投票できません。`;
    case "game1/setBallots":
      return cmd.userIds.length > 1 ? `${cmd.userIds.length} 人の票数を ${cmd.count} 票にします。` : null;
    case "game1/transferVotes":
      if (!cmd.from || !cmd.to) return null;
    {
      const roomOf = (id: string) => view.game1.rooms.find((r) => r.members.some((m) => m.id === id));
      const [a, b] = [roomOf(cmd.from), roomOf(cmd.to)];
      const crossRoom = a && b && a.no !== b.no ? `\n※ 部屋が違う人への譲渡です（${a.name} → ${b.name}）` : "";
      return `${name(cmd.from)} の累計得票から ${cmd.count} 票を ${name(cmd.to)} に譲渡します。${crossRoom}`;
    }
    case "game1/transferBallots":
      if (!cmd.from || !cmd.to) return null;
      return `${name(cmd.from)} の投票権（毎ターン配る票）から ${cmd.count} 票を ${name(cmd.to)} に譲渡します。\n譲渡した票数は次のターン以降も続きます。`;
    case "game2/smuggle":
      return `${group(cmd.group)}の密輸成功として、相手グループの所持金から ${formatYen(cmd.amount)} を移します。`;
    case "game2/setAmount":
      return `${group(cmd.group)}の${cmd.kind === "cash" ? "所持金" : "密輸額"}を ${formatYen(cmd.amount)} にします。`;
    case "game2/addAmount":
      return `${group(cmd.group)}の${cmd.kind === "cash" ? "所持金" : "密輸額"}を ${cmd.delta >= 0 ? "+" : ""}${formatYen(cmd.delta)} します。`;
    case "game3/startTurn":
      return (
        `少数決 ターン${view.game3.turn + 1} を開始します（質問の入力待ちになります）。` +
        (view.game3.activeCount <= GAME3_END_THRESHOLD ? `\n\n※ 勝ち残りは ${view.game3.activeCount} 人です。${GAME3_END_THRESHOLD}人以下なので、本来は少数決を終了します。` : "")
      );
    case "game3/revote":
      return `少数決 ターン${view.game3.turn} の再投票を、同じ質問で始めます（ターン数には数えません。1回まで）。`;
    case "game3/openVoting":
      return `少数決 ターン${view.game3.turn} の投票を開始します。`;
    case "game3/close":
      return `少数決 ターン${view.game3.turn} の投票を締め切ります。締め切った後は投票できません。`;
    case "flow/setNotice":
      return `案内「${cmd.notice.title}」を、中継画面と参加者の待機画面に表示します。`;
    case "flow/clearNotice":
      return "表示中の案内を消します。";
    default:
      return null;
  }
}

/** 直前に送った操作を覚えておき、同じ操作が DUPLICATE_WINDOW 以内にもう一度来たら止める */
export class DuplicateGuard {
  private last: { key: string; at: number } | null = null;

  /** 送ってよければ true（送ったものとして記録する）。止めるなら false */
  allow(cmd: Command, now = Date.now()): boolean {
    if (REPEATABLE_COMMANDS.has(cmd.type)) return true;
    const key = JSON.stringify(cmd);
    if (this.last && this.last.key === key && now - this.last.at < DUPLICATE_WINDOW) return false;
    this.last = { key, at: now };
    return true;
  }
}
