// タイマーの帯（参加者の画面の上に出す）。残り時間はこの部品の中だけで毎秒更新し、画面全体は描き直さない
import type { TimerView } from "../../shared/views";
import { formatRemaining, useTimerRemaining } from "../lib/timer";

export function TimerStrip({ timer, clockOffset }: { timer: TimerView; clockOffset: number }) {
  const remaining = useTimerRemaining(timer, clockOffset) ?? 0;
  const paused = timer.endsAt === null;
  return (
    <div className={`nr-timer ${paused ? "is-paused" : remaining === 0 ? "is-over" : remaining < 60_000 ? "is-low" : ""}`} role="timer" aria-live="off">
      <span className="nr-timer-label">{timer.label}</span>
      <span className="nr-timer-value">{formatRemaining(remaining)}</span>
      {paused && <span className="nr-timer-note">一時停止中</span>}
      {!paused && remaining === 0 && <span className="nr-timer-note">時間です（運営の案内をお待ちください）</span>}
    </div>
  );
}
