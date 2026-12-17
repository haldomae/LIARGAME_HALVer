import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING, type ScoringSettings } from "../../../shared/scoring";
import { Session } from "../session";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView } from "../views";
import { gradeOf, scoreBreakdown, scoreOf } from "./scoring";

const points = (over: Partial<Omit<ScoringSettings, "locked">> = {}) => ({
  type: "scoring/set" as const,
  settings: { mode: "points" as const, pointsPerMedal: 100, grades: { ...DEFAULT_SCORING.grades }, bonus: { kind: "none" as const, value: 1, cap: 0 }, ...over },
});

/** a〜f の6人。英雄ゲームで a・b・c が勝ち残り（発表は別）、d・e・f は負け */
function afterGame1(announce: boolean): Session {
  const s = sessionWithUsers(["a", "b", "c", "d", "e", "f"], 10);
  run(
    s,
    { type: "flow/setScreen", screen: "game1" },
    ...(["a", "b", "c", "d", "e", "f"] as const).map((id, i) => ({ type: "game1/assign" as const, userId: id, room: (i % 3) as 0 | 1 | 2 })),
    { type: "game1/setTotalTurns", count: 9 },
    { type: "game1/startTurn" },
    { type: "game1/close" },
    { type: "game1/setWinnersPerRoom", count: 1 },
    { type: "game1/settle", winners: ["a", "b", "c"] },
  );
  if (announce) run(s, { type: "game1/announce" });
  return s;
}

describe("有効メダル枚数制（初期値）", () => {
  it("得点は 有効なメダルの枚数 × 1枚のポイント（初期値100）。グレードや内訳は送らない", () => {
    const s = afterGame1(true);
    expect(s.state.scoring.mode).toBe("count");
    expect(scoreOf(s.state, "a")).toBe(1000);
    run(s, { type: "medal/transfer", from: "d", to: "a", owner: "d", count: 4 });
    const v = buildPlayerView(s.state, "a")!;
    expect(v.score).toBeNull();
    expect(v.medals[0]?.grade).toBeUndefined();
    // 敗退者（d）名義のメダルは無効
    expect(v.medalSummary).toEqual({ validCount: 10, invalidCount: 4, score: 1000, pointsPerMedal: 100 });
  });

  it("1枚のポイントは管理画面で変えられる。新しく作る人の初期メダルは100枚", () => {
    const s = afterGame1(true);
    run(s, { type: "scoring/set", settings: { ...DEFAULT_SCORING, pointsPerMedal: 50 } });
    expect(scoreOf(s.state, "a")).toBe(500);
    expect(() => run(s, { type: "scoring/set", settings: { ...DEFAULT_SCORING, pointsPerMedal: 0 } })).toThrow("1〜100000");
    expect(new Session().state.medals.initialCount).toBe(100);
  });
});

describe("メダルのグレード", () => {
  it("発行者の発表済みの結果で決まる（発表前は STANDARD のまま。勝敗が推測できない）", () => {
    const before = afterGame1(false);
    expect(gradeOf(before.state, "a")).toBe("standard");
    expect(gradeOf(before.state, "d")).toBe("standard");
    const s = afterGame1(true);
    expect(gradeOf(s.state, "a")).toBe("bronze");
    expect(gradeOf(s.state, "d")).toBe("invalid"); // 発表で敗退したので無効
  });

  it("密輸ゲームの勝利で SILVER、少数決の勝ち残りで GOLD。発表の取り消し・取り消し操作でも整合する", () => {
    const s = afterGame1(true);
    run(s, { type: "game1/cancelAnnounce" });
    expect(gradeOf(s.state, "a")).toBe("standard");
    run(s, { type: "game1/announce" }, { type: "game2/assign", userId: "a", group: 0 }, { type: "game2/assign", userId: "b", group: 1 }, { type: "game2/settle", winner: 0 });
    expect(gradeOf(s.state, "a")).toBe("silver");
    expect(gradeOf(s.state, "b")).toBe("invalid");
    run(s, { type: "admin/undo" });
    expect(gradeOf(s.state, "b")).toBe("bronze");
    run(s, { type: "game2/settle", winner: 0 }, { type: "flow/setScreen", screen: "game3" }, { type: "game3/settle", survivors: ["a"] });
    expect(gradeOf(s.state, "a")).toBe("gold");
  });
});

describe("ポイント制", () => {
  it("メダルの価値は発行者のグレード。誰が持っていても同じ。無効なメダルは0点", () => {
    const s = afterGame1(true);
    run(s, points(), { type: "medal/transfer", from: "a", to: "e", owner: "a", count: 3 }, { type: "medal/transfer", from: "f", to: "b", owner: "f", count: 4 });
    // b：自分のメダル10枚（BRONZE 2点）＋ f のメダル4枚（無効 0点）
    expect(scoreBreakdown(s.state, "b")).toMatchObject({ base: 20, bonus: 0, total: 20 });
    // e（敗退）：a のメダル3枚（BRONZE 2点）。自分のメダルは無効
    expect(scoreOf(s.state, "e")).toBe(6);
    const v = buildPlayerView(s.state, "e")!;
    expect(v.score?.total).toBe(6);
    expect(v.medals.find((m) => m.ownerId === "a")).toMatchObject({ grade: "bronze", value: 2 });
  });

  it("交換ボーナス：固定・倍率・収集。無効なメダルには付けない。上限で止まる", () => {
    const s = afterGame1(true);
    run(
      s,
      { type: "medal/transfer", from: "b", to: "a", owner: "b", count: 3 },
      { type: "medal/transfer", from: "c", to: "a", owner: "c", count: 2 },
      { type: "medal/transfer", from: "d", to: "a", owner: "d", count: 5 },
    );
    // a：自分10・b 3・c 2（すべて BRONZE 2点）・d 5（無効）
    run(s, points({ bonus: { kind: "fixed", value: 1, cap: 0 } }));
    expect(scoreBreakdown(s.state, "a")).toMatchObject({ base: 30, bonus: 5 });
    run(s, points({ bonus: { kind: "multiplier", value: 1.5, cap: 0 } }));
    expect(scoreBreakdown(s.state, "a")).toMatchObject({ base: 30, bonus: 5 });
    run(s, points({ bonus: { kind: "collection", value: 3, cap: 0 } }));
    expect(scoreBreakdown(s.state, "a")).toMatchObject({ bonus: 6 });
    run(s, points({ bonus: { kind: "collection", value: 3, cap: 4 } }));
    expect(scoreBreakdown(s.state, "a")).toMatchObject({ bonus: 4, total: 34 });
  });

  it("同じメダルを何度交換しても得点は増えない（今持っているメダルだけで計算する）", () => {
    const s = afterGame1(true);
    run(s, points({ bonus: { kind: "fixed", value: 1, cap: 0 } }));
    const before = [scoreOf(s.state, "a"), scoreOf(s.state, "b")];
    for (let i = 0; i < 5; i++) {
      run(s, { type: "medal/exchange", a: "a", b: "b", aGives: { owner: "a", count: 2 }, bGives: { owner: "b", count: 2 } });
      run(s, { type: "medal/exchange", a: "a", b: "b", aGives: { owner: "b", count: 2 }, bGives: { owner: "a", count: 2 } });
    }
    expect([scoreOf(s.state, "a"), scoreOf(s.state, "b")]).toEqual(before);
  });

  it("本番用に固定すると変更できない。操作は管理者のみ", () => {
    const s = afterGame1(true);
    run(s, { type: "scoring/lock", locked: true });
    expect(() => run(s, points())).toThrow("固定されています");
    expect(() => s.dispatch(player("a"), { type: "scoring/lock", locked: false })).toThrow("管理者のみ");
    run(s, { type: "scoring/lock", locked: false }, points());
    expect(buildAdminView(s, new Set()).scoring.mode).toBe("points");
  });

  it("最終結果・公開ランキングもポイント制の得点で並ぶ", () => {
    const s = afterGame1(true);
    run(s, points({ grades: { standard: 1, bronze: 5, silver: 6, gold: 7 } }), { type: "medal/transfer", from: "a", to: "e", owner: "a", count: 10 });
    run(s, { type: "flow/setScreen", screen: "final" }, { type: "medal/setTradingClosed", closed: true }, { type: "final/freeze" });
    expect(buildAdminView(s, new Set()).final.frozen!.find((r) => r.id === "e")).toMatchObject({ score: 50, validCount: 10 });
  });
});
