// 状態・取り消し用の履歴・操作ログをまとめて管理する
// Durable Object から使うが、純粋なTypeScriptなのでテストで直接動かせる
import type { Command, ResetCommand } from "../../shared/commands";
import type { LogEntry } from "../../shared/types";
import { actorLabel, requireAdmin, type Actor } from "./actor";
import { applyCommand } from "./apply";
import { applyStateReset } from "./core/reset";
import { GameError } from "./errors";
import { createInitialState, type RootState } from "./state";

const MAX_HISTORY = 30;
const MAX_LOGS = 200;

export interface HistoryEntry {
  id: number;
  state: RootState;
}

export interface SessionData {
  state: RootState;
  /** 管理者の操作の直前の状態（新しいものが末尾）。id は保存用の通し番号 */
  history: HistoryEntry[];
  nextHistoryId: number;
  logs: LogEntry[];
  seq: number;
  /** 最後の管理者操作の後にプレイヤーの操作があったか（あれば取り消し不可） */
  playerActedSinceAdmin: boolean;
}

export function createSessionData(): SessionData {
  return { state: createInitialState(), history: [], nextHistoryId: 1, logs: [], seq: 0, playerActedSinceAdmin: false };
}

export class Session {
  constructor(public data: SessionData = createSessionData()) {}

  get state(): RootState {
    return this.data.state;
  }

  get canUndo(): boolean {
    return this.data.history.length > 0 && !this.data.playerActedSinceAdmin;
  }

  /**
   * コマンドを実行する。失敗したら GameError を投げ、状態は変わらない
   * 管理者の操作は取り消せるように直前の状態を履歴に残す
   */
  dispatch(actor: Actor, cmd: Command, now = Date.now()): string {
    if (cmd.type === "admin/undo") return this.undo(actor, now);
    if (cmd.type.startsWith("reset/")) return this.reset(actor, cmd as ResetCommand, now);

    const before = this.data.state;
    const draft = structuredClone(before);
    const summary = applyCommand(draft, actor, cmd);
    this.data.state = draft;

    if (actor.role === "admin") {
      this.data.history.push({ id: this.data.nextHistoryId++, state: before });
      if (this.data.history.length > MAX_HISTORY) this.data.history.shift();
      this.data.playerActedSinceAdmin = false;
      this.log(actor, cmd.type, summary, now);
    } else {
      this.data.playerActedSinceAdmin = true;
    }
    return summary;
  }

  private undo(actor: Actor, now: number): string {
    requireAdmin(actor);
    if (this.data.history.length === 0) throw new GameError("取り消せる操作がありません");
    if (this.data.playerActedSinceAdmin) {
      // 状態を丸ごと戻すと、その間のプレイヤーの投票なども消えてしまうため
      throw new GameError("直前の操作の後にプレイヤーの操作があったため取り消せません。個別の操作で修正してください");
    }
    this.data.state = this.data.history.pop()!.state;
    const last = [...this.data.logs].reverse().find((l) => l.commandType !== "admin/undo");
    const summary = `取り消し：${last?.summary ?? "直前の操作"}`;
    this.log(actor, "admin/undo", summary, now);
    return summary;
  }

  /**
   * リセット。消したデータが取り消し用の履歴に残らないように、履歴もすべて消す（リセットは取り消せない）
   * 保存先からの削除は、呼び出し側（Durable Object）が保存するときに行われる
   */
  private reset(actor: Actor, cmd: ResetCommand, now: number): string {
    requireAdmin(actor);
    let summary: string;
    switch (cmd.type) {
      case "reset/game":
      case "reset/users": {
        const draft = structuredClone(this.data.state);
        summary = applyStateReset(draft, cmd);
        this.data.state = draft;
        break;
      }
      case "reset/logs":
        this.data.logs = [];
        summary = "操作ログを消去";
        break;
      case "reset/all":
        this.data = createSessionData();
        summary = "すべてのデータと設定をリセット";
        break;
      default:
        throw new GameError(`不明なコマンドです: ${(cmd as { type: string }).type}`);
    }
    this.data.history = [];
    this.data.playerActedSinceAdmin = false;
    this.log(actor, cmd.type, summary, now);
    return summary;
  }

  private log(actor: Actor, commandType: string, summary: string, now: number): void {
    this.data.seq += 1;
    this.data.logs.push({ seq: this.data.seq, at: now, actor: actorLabel(actor), commandType, summary });
    if (this.data.logs.length > MAX_LOGS) this.data.logs.shift();
  }
}
