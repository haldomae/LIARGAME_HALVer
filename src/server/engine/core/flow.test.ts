import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { player, run, sessionWithUsers } from "../testing";
import { buildPlayerView, buildScreenView } from "../views";
import { timerRemaining } from "./flow";
import { normalizeState } from "../state";

describe("タイマー", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T10:00:00+09:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("開始・一時停止・再開・延長。残り時間は終了時刻から各画面で計算する", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "flow/timerStart", seconds: 300, label: "投票締切まで" });
    const t0 = Date.now();
    expect(buildScreenView(s.state).timer).toEqual({ label: "投票締切まで", durationMs: 300_000, endsAt: t0 + 300_000, remainingMs: null });
    expect(buildPlayerView(s.state, "a")!.timer?.endsAt).toBe(t0 + 300_000);

    vi.advanceTimersByTime(60_000);
    run(s, { type: "flow/timerPause" });
    expect(s.state.timer).toMatchObject({ endsAt: null, remainingMs: 240_000 });
    // 止まっている間は減らない
    vi.advanceTimersByTime(30_000);
    expect(timerRemaining(s.state.timer!, Date.now())).toBe(240_000);
    run(s, { type: "flow/timerExtend", seconds: 60 });
    expect(s.state.timer).toMatchObject({ remainingMs: 300_000, durationMs: 360_000 });
    run(s, { type: "flow/timerResume" });
    expect(s.state.timer?.endsAt).toBe(Date.now() + 300_000);
    run(s, { type: "flow/timerExtend", seconds: -600 });
    expect(timerRemaining(s.state.timer!, Date.now())).toBe(0); // 0より小さくしない
  });

  it("0 になっても自動では何も締め切らない（タイマーは表示だけ）", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/autoAssign" }, { type: "game1/setTotalTurns", count: 9 }, { type: "game1/startTurn" }, { type: "flow/timerStart", seconds: 10, label: "締切" });
    vi.advanceTimersByTime(60_000);
    expect(s.state.game1.phase).toBe("voting");
  });

  it("状態にない操作や、範囲外の時間は受け付けない。操作は管理者のみ", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "flow/timerPause" })).toThrow("動いているタイマー");
    expect(() => run(s, { type: "flow/timerStart", seconds: 0, label: "" })).toThrow("1秒〜3時間");
    run(s, { type: "flow/timerStart", seconds: 5, label: "" });
    expect(s.state.timer?.label).toBe("残り時間");
    expect(() => run(s, { type: "flow/timerResume" })).toThrow("一時停止中");
    expect(() => s.dispatch(player("a"), { type: "flow/timerClear" })).toThrow("管理者のみ");
    run(s, { type: "flow/timerClear" });
    expect(s.state.timer).toBeNull();
  });
});

describe("休憩・移動の案内（2026-12-18 廃止）", () => {
  it("以前の保存データに案内が残っていても読み捨て、中継画面・参加者には送らない", () => {
    const s = sessionWithUsers(["a"]);
    const saved = { ...JSON.parse(JSON.stringify(s.state)), notice: { kind: "break", title: "昼食休憩", body: "", next: "", startAt: "" } };
    const state = normalizeState(saved);
    expect("notice" in state).toBe(false);
    expect("notice" in buildScreenView(state)).toBe(false);
    expect("notice" in buildPlayerView(state, "a")!).toBe(false);
  });
});
