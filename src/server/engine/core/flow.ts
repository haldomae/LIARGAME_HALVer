// 進行：全員の画面の切り替え、タイマー、待機・休憩・移動の案内
import type { FlowCommand } from "../../../shared/commands";
import type { TimerView } from "../../../shared/views";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import type { RootState } from "../state";

const SCREEN_NAMES = { waiting: "待機画面", game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決", final: "最終結果" } as const;
const NOTICE_KINDS = { waiting: "待機", break: "休憩", move: "移動" } as const;
/** タイマーの長さの上限（3時間） */
const MAX_TIMER_SECONDS = 3 * 60 * 60;
const MAX_TEXT = { title: 40, body: 200, next: 40, startAt: 20, label: 30 } as const;

function text(value: unknown, max: number, name: string): string {
  const t = typeof value === "string" ? value.trim() : "";
  if (t.length > max) throw new GameError(`${name}は${max}文字以内にしてください`);
  return t;
}

/** 今の残り時間（ms） */
export function timerRemaining(t: TimerView, now: number): number {
  return t.endsAt !== null ? Math.max(0, t.endsAt - now) : (t.remainingMs ?? 0);
}

const fmt = (seconds: number) => `${Math.floor(Math.abs(seconds) / 60)}分${Math.abs(seconds) % 60 ? `${Math.abs(seconds) % 60}秒` : ""}`;

export function handleFlowCommand(draft: RootState, actor: Actor, cmd: FlowCommand, now = Date.now()): string {
  requireAdmin(actor);
  switch (cmd.type) {
    case "flow/setScreen":
      draft.screen = cmd.screen;
      return `画面を「${SCREEN_NAMES[cmd.screen]}」に切り替え`;
    case "flow/timerStart": {
      if (!Number.isInteger(cmd.seconds) || cmd.seconds <= 0 || cmd.seconds > MAX_TIMER_SECONDS) throw new GameError("時間は1秒〜3時間で指定してください");
      const label = text(cmd.label, MAX_TEXT.label, "タイマーの名前") || "残り時間";
      draft.timer = { label, durationMs: cmd.seconds * 1000, endsAt: now + cmd.seconds * 1000, remainingMs: null };
      return `タイマー「${label}」を ${fmt(cmd.seconds)} で開始`;
    }
    case "flow/timerPause": {
      const t = draft.timer;
      if (!t || t.endsAt === null) throw new GameError("動いているタイマーがありません");
      draft.timer = { ...t, endsAt: null, remainingMs: timerRemaining(t, now) };
      return `タイマー「${t.label}」を一時停止`;
    }
    case "flow/timerResume": {
      const t = draft.timer;
      if (!t || t.remainingMs === null) throw new GameError("一時停止中のタイマーがありません");
      draft.timer = { ...t, endsAt: now + t.remainingMs, remainingMs: null };
      return `タイマー「${t.label}」を再開`;
    }
    case "flow/timerExtend": {
      const t = draft.timer;
      if (!t) throw new GameError("タイマーがありません");
      if (!Number.isInteger(cmd.seconds) || cmd.seconds === 0 || Math.abs(cmd.seconds) > MAX_TIMER_SECONDS) throw new GameError("延長する時間を秒で指定してください");
      const ms = cmd.seconds * 1000;
      // 短縮しても0より小さくはしない
      draft.timer =
        t.endsAt !== null
          ? { ...t, endsAt: Math.max(now, t.endsAt + ms), durationMs: Math.max(0, t.durationMs + ms) }
          : { ...t, remainingMs: Math.max(0, (t.remainingMs ?? 0) + ms), durationMs: Math.max(0, t.durationMs + ms) };
      return `タイマー「${t.label}」を ${cmd.seconds > 0 ? "延長" : "短縮"}（${fmt(cmd.seconds)}）`;
    }
    case "flow/timerClear":
      if (!draft.timer) throw new GameError("タイマーがありません");
      draft.timer = null;
      return "タイマーを消去";
    case "flow/setNotice": {
      const n = cmd.notice;
      if (!n || !(n.kind in NOTICE_KINDS)) throw new GameError("案内の種類を選んでください");
      const title = text(n.title, MAX_TEXT.title, "見出し");
      if (!title) throw new GameError("見出しを入力してください");
      draft.notice = {
        kind: n.kind,
        title,
        body: text(n.body, MAX_TEXT.body, "補足"),
        next: text(n.next, MAX_TEXT.next, "次のゲーム"),
        startAt: text(n.startAt, MAX_TEXT.startAt, "開始予定"),
      };
      return `${NOTICE_KINDS[n.kind]}の案内を表示：${title}`;
    }
    case "flow/clearNotice":
      if (!draft.notice) throw new GameError("案内は出ていません");
      draft.notice = null;
      return "案内を消去";
  }
}
