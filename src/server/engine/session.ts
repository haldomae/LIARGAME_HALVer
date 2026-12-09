// 状態・取り消し用の履歴・操作ログをまとめて管理する
// Durable Object から使うが、純粋なTypeScriptなのでテストで直接動かせる
import type { Command, ResetCommand } from "../../shared/commands";
import type { LogEntry } from "../../shared/types";
import { actorLabel, requireAdmin, type Actor } from "./actor";
import { applyCommand } from "./apply";
import { applyStateReset } from "./core/reset";
import { GameError } from "./errors";
import { createInitialState, normalizeState, type RootState } from "./state";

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
   * 今のデータの控え（保存に失敗したときに、操作の前に戻すため）
   * 状態は操作ごとに丸ごと作り直すので、配列だけを複製すれば十分
   */
  snapshot(): SessionData {
    return { ...this.data, history: [...this.data.history], logs: [...this.data.logs] };
  }

  /** snapshot() の時点に戻す */
  rollback(snap: SessionData): void {
    this.data = { ...snap, history: [...snap.history], logs: [...snap.logs] };
  }

  /**
   * 「取り消す」で戻る操作（の操作ログ）。取り消せないとき、または分からないときは null
   * 操作ログを新しい順に見て、取り消し済みの操作（「取り消し」1件につき1件）を飛ばした最初の操作が対象
   */
  get undoTarget(): LogEntry | null {
    if (!this.canUndo) return null;
    let skip = 0;
    for (let i = this.data.logs.length - 1; i >= 0; i--) {
      const l = this.data.logs[i]!;
      if (l.commandType === "admin/undo") skip += 1;
      else if (skip > 0) skip -= 1;
      else return l;
    }
    return null;
  }

  /**
   * コマンドを実行する。失敗したら GameError を投げ、状態は変わらない
   * 管理者の操作は取り消せるように直前の状態を履歴に残す
   */
  dispatch(actor: Actor, cmd: Command, now = Date.now()): string {
    if (cmd.type === "admin/undo") return this.undo(actor, now, cmd.expectSeq);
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

  private undo(actor: Actor, now: number, expectSeq?: number): string {
    requireAdmin(actor);
    if (this.data.history.length === 0) throw new GameError("取り消せる操作がありません");
    if (this.data.playerActedSinceAdmin) {
      // 状態を丸ごと戻すと、その間のプレイヤーの投票なども消えてしまうため
      throw new GameError("直前の操作の後にプレイヤーの操作があったため取り消せません。個別の操作で修正してください");
    }
    const target = this.undoTarget;
    // 確認してから押すまでの間に、別の管理者が操作していたら取り消さない（別の人の操作を消してしまうため）
    if (expectSeq !== undefined && target?.seq !== expectSeq) {
      throw new GameError("ほかの管理者が操作したため、取り消す対象が変わりました。内容を確認してから、もう一度「取り消す」を押してください");
    }
    this.data.state = this.data.history.pop()!.state;
    const who = target?.operator ? `（${target.operator} の操作）` : "";
    const summary = `取り消し：${target?.summary ?? "直前の操作"}${who}`;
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

  /**
   * バックアップから状態を戻す（管理者のみ）。取り消し用の履歴に今の状態を残すので、「取り消す」で戻せる
   * 操作ログは今のものを残し、復元したことを記録する
   */
  restore(actor: Actor, saved: unknown, label: string, now = Date.now()): string {
    requireAdmin(actor);
    if (typeof saved !== "object" || saved === null || !Array.isArray((saved as { userOrder?: unknown }).userOrder)) {
      throw new GameError("バックアップの形式が正しくありません");
    }
    const restored = normalizeState(structuredClone(saved));
    assertConsistent(restored);
    this.data.history.push({ id: this.data.nextHistoryId++, state: this.data.state });
    if (this.data.history.length > MAX_HISTORY) this.data.history.shift();
    this.data.state = restored;
    this.data.playerActedSinceAdmin = false;
    const summary = `バックアップから復元（${label}・ユーザー ${restored.userOrder.length} 人）`;
    this.log(actor, "admin/restore", summary, now);
    return summary;
  }

  private log(actor: Actor, commandType: string, summary: string, now: number): void {
    this.data.seq += 1;
    const operator = actor.role === "admin" ? actor.operator : undefined;
    this.data.logs.push({ seq: this.data.seq, at: now, actor: actorLabel(actor), commandType, summary, ...(operator ? { operator } : {}) });
    if (this.data.logs.length > MAX_LOGS) this.data.logs.shift();
  }
}

/**
 * 復元する状態の整合性を確かめる（ユーザー一覧と表示順が一致し、メダルの持ち主・保有者が実在するか）
 * 1つの時点の状態を丸ごと戻すので、投票・メダル・敗退の状態は互いに食い違わない。ここでは壊れたファイルを弾く
 */
function assertConsistent(state: RootState): void {
  const ids = Object.keys(state.users);
  const order = new Set(state.userOrder);
  if (order.size !== state.userOrder.length || ids.length !== order.size || !ids.every((id) => order.has(id))) {
    throw new GameError("バックアップのユーザー一覧が壊れているため、復元できません");
  }
  for (const [holder, owners] of Object.entries(state.medals.holdings)) {
    if (!state.users[holder] || Object.keys(owners).some((owner) => !state.users[owner])) {
      throw new GameError("バックアップのメダルの記録が壊れているため、復元できません");
    }
  }
}
