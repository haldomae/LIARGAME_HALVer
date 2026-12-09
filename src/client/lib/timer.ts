// タイマーの残り時間（各画面で計算する。毎秒サーバーに問い合わせたりはしない）
import { useEffect, useState } from "react";
import type { TimerView } from "../../shared/views";

/** 残り時間（ms）。動いているときは1秒ごとに更新する */
export function useTimerRemaining(timer: TimerView | null, clockOffset: number): number | null {
  const running = timer?.endsAt != null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running, timer?.endsAt]);
  if (!timer) return null;
  if (timer.endsAt !== null) return Math.max(0, timer.endsAt - (now + clockOffset));
  return timer.remainingMs ?? 0;
}

/** 「12:05」の形（1時間以上は「1:02:05」） */
export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
