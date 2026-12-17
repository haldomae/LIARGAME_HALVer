// 管理画面の二重処理の防止（画面のデザインを差し替えても残す）
// 同じ操作が短い間に2回送られたら、2回目を止める（DuplicateGuard）。ボタンの連打や、2人の管理者の同時操作を防ぐ
// ※ 確認ダイアログ（confirmMessage）は 2026-12-17 に廃止し、管理画面の2段階のボタン（入力 → 画面内で確認 → 確定）に置き換えた
import { DUPLICATE_WINDOW, REPEATABLE_COMMANDS, type Command } from "../../shared/commands";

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
