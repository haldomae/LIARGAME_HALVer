import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING } from "../../../shared/scoring";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";
import { scoreBreakdown, scoreOf } from "./scoring";

const on = () => {
  const s = sessionWithUsers(["a", "b", "c", "d"]);
  run(s, { type: "missions/setEnabled", enabled: true }, { type: "missions/assign", userId: "a", missionId: "m1" }, { type: "missions/assign", userId: "b", missionId: "m2" });
  return s;
};

describe("シークレットミッション", () => {
  it("初期値は OFF。OFF のときは参加者・中継画面にミッションの情報を一切入れない", () => {
    const s = sessionWithUsers(["a", "b"]);
    expect(s.state.missions.enabled).toBe(false);
    run(s, { type: "missions/assign", userId: "a", missionId: "m1" }, { type: "missions/achieve", userId: "a", achieved: true }, { type: "missions/publish" });
    expect(buildPlayerView(s.state, "a")!.mission).toBeNull();
    expect(buildScreenView(s.state).missions).toEqual([]);
  });

  it("自分のミッションは自分にだけ届く。未公開の達成は中継画面に出さない", () => {
    const s = on();
    expect(buildPlayerView(s.state, "a")!.mission).toMatchObject({ title: "ネゴシエーター", achieved: false });
    expect(buildPlayerView(s.state, "c")!.mission).toBeNull();
    expect(JSON.stringify(buildPlayerView(s.state, "a"))).not.toContain("トレーダー"); // b のミッション
    run(s, { type: "missions/achieve", userId: "a", achieved: true });
    expect(buildPlayerView(s.state, "a")!.mission).toMatchObject({ achieved: true, published: false });
    expect(buildScreenView(s.state).missions).toEqual([]);
    expect(JSON.stringify(buildScreenView(s.state))).not.toContain("ネゴシエーター");
  });

  it("公開すると、今のゲーム・ターン・部屋と一緒に中継画面に出る", () => {
    const s = on();
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/assign", userId: "a", room: 2 }, { type: "game1/setTotalTurns", count: 9 }, { type: "game1/startTurn" }, { type: "game1/close" });
    run(s, { type: "missions/achieve", userId: "a", achieved: true }, { type: "missions/publish" });
    expect(buildScreenView(s.state).missions).toEqual([expect.objectContaining({ name: "名前a", title: "ネゴシエーター", game: "game1", turn: 1, room: 2 })]);
    expect(() => run(s, { type: "missions/publish" })).toThrow("未公開の達成はありません");
    run(s, { type: "missions/unpublish", userId: "a" });
    expect(buildScreenView(s.state).missions).toEqual([]);
  });

  it("達成は1人1回（二重に付与しない）。未割り当ての人は記録できない", () => {
    const s = on();
    run(s, { type: "missions/achieve", userId: "a", achieved: true });
    expect(() => run(s, { type: "missions/achieve", userId: "a", achieved: true })).toThrow("すでに達成");
    expect(() => run(s, { type: "missions/achieve", userId: "c", achieved: true })).toThrow("割り当てられていません");
    expect(() => run(s, { type: "missions/assign", userId: "a", missionId: "m3" })).toThrow("達成済み");
  });

  it("報酬ポイントは、ポイント制で ON のときだけ。枚数制では順位に影響しない", () => {
    const s = on();
    run(s, { type: "missions/achieve", userId: "a", achieved: true });
    expect(scoreOf(s.state, "a")).toBe(10);
    run(s, { type: "scoring/set", settings: { mode: "points", grades: { ...DEFAULT_SCORING.grades }, bonus: { kind: "none", value: 1, cap: 0 }, missionPoints: 2 } });
    expect(scoreBreakdown(s.state, "a")).toMatchObject({ base: 10, mission: 2, total: 12 });
    expect(scoreBreakdown(s.state, "b").mission).toBe(0);
    run(s, { type: "missions/setEnabled", enabled: false });
    expect(scoreOf(s.state, "a")).toBe(10);
  });

  it("ランダムな割り当ては、お題がなるべく均等になる。未割り当ての人だけにもできる", () => {
    const s = sessionWithUsers(Array.from({ length: 16 }, (_, i) => `u${i}`));
    run(s, { type: "missions/assignRandom", overwrite: false });
    const counts = Object.values(s.state.missions.assignments).reduce<Record<string, number>>((a, id) => ({ ...a, [id]: (a[id] ?? 0) + 1 }), {});
    expect(Object.keys(counts)).toHaveLength(8);
    expect(Object.values(counts).every((n) => n === 2)).toBe(true);
    const before = { ...s.state.missions.assignments };
    run(s, { type: "user/create", users: [{ id: "new", name: "新人" }] }, { type: "missions/assignRandom", overwrite: false });
    expect(Object.entries(before).every(([id, m]) => s.state.missions.assignments[id] === m)).toBe(true);
    expect(s.state.missions.assignments.new).toBeDefined();
  });

  it("お題の追加・編集・削除。達成者のいるお題は削除できない。ユーザーを削除すると記録も消える", () => {
    const s = on();
    run(s, { type: "missions/upsert", title: "テスト", detail: "テストする" });
    expect(buildAdminView(s, new Set()).missions.catalog.at(-1)).toMatchObject({ title: "テスト" });
    run(s, { type: "missions/achieve", userId: "a", achieved: true });
    expect(() => run(s, { type: "missions/remove", id: "m1" })).toThrow("達成した人がいる");
    run(s, { type: "user/delete", userId: "a" });
    expect(s.state.missions.achievements.a).toBeUndefined();
    run(s, { type: "missions/remove", id: "m1" });
  });

  it("操作は管理者のみ", () => {
    const s = on();
    expect(() => s.dispatch(player("a"), { type: "missions/achieve", userId: "a", achieved: true })).toThrow("管理者のみ");
  });
});
