import { describe, expect, it } from "vitest";
import type { FinalPlayerView, FinalScreenView } from "../../../shared/final";
import type { Session } from "../session";
import { normalizeState } from "../state";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

function playerFinal(s: Session, id: string): FinalPlayerView {
  const game = buildPlayerView(s.state, id)!.game;
  if (game.screen !== "final") throw new Error("final のはず");
  return game;
}

function screenFinal(s: Session): FinalScreenView {
  const game = buildScreenView(s.state).game;
  if (game.screen !== "final") throw new Error("final のはず");
  return game;
}

const admin = (s: Session) => buildAdminView(s, new Set()).final;

/**
 * 7人。有効なメダルの枚数：a 16 / b 13 / c 10 / d 10 / e 7 / f 4（敗退）/ g 0（敗退・自分のメダルは無効）
 * g のメダルは無効なので、g から受け取った分は数えない
 */
function endgame(): Session {
  const s = sessionWithUsers(["a", "b", "c", "d", "e", "f", "g"], 10);
  run(
    s,
    { type: "flow/setScreen", screen: "final" },
    { type: "medal/transfer", from: "e", to: "a", owner: "e", count: 3 },
    { type: "medal/transfer", from: "f", to: "a", owner: "f", count: 3 },
    { type: "medal/transfer", from: "f", to: "b", owner: "f", count: 3 },
    { type: "medal/transfer", from: "g", to: "b", owner: "g", count: 5 },
    { type: "user/setStatus", userId: "g", status: "eliminated" },
  );
  return s;
}

describe("最終結果（TOP5）", () => {
  it("有効なメダルの枚数 × 100ポイントで順位を決める。発行者が敗退したメダルは数えない。0点の人は対象外", () => {
    const s = endgame();
    expect(admin(s).preview.map((r) => [r.id, r.rank, r.validCount, r.score])).toEqual([
      ["a", 1, 16, 1600],
      ["b", 2, 13, 1300],
      ["c", 3, 10, 1000],
      ["d", 3, 10, 1000],
      ["e", 5, 7, 700],
      ["f", 6, 4, 400],
    ]);
  });

  it("勝ち残ったゲームによる優先はなく、敗退者も対象（設定で勝ち残りのみにできる）", () => {
    const s = endgame();
    run(s, { type: "user/setStatus", userId: "a", status: "eliminated" });
    // a が敗退すると a のメダルは無効になるが、a が持っている他人のメダルは有効
    expect(admin(s).preview[0]).toMatchObject({ id: "b", active: true });
    expect(admin(s).preview.find((r) => r.id === "a")).toMatchObject({ score: 600, active: false });
    run(s, { type: "final/setIncludeEliminated", include: false });
    expect(admin(s).preview.some((r) => r.id === "a")).toBe(false);
  });

  it("最終集計で順位を固定し、その後のメダルの移動では変わらない", () => {
    const s = endgame();
    run(s, { type: "final/freeze" });
    run(s, { type: "medal/transfer", from: "c", to: "e", owner: "c", count: 10 });
    expect(admin(s).frozen!.find((r) => r.id === "e")?.score).toBe(700);
    expect(() => run(s, { type: "final/freeze" })).toThrow("すでに最終集計");
    expect(() => run(s, { type: "final/setIncludeEliminated", include: false })).toThrow("最終集計の後");
  });

  it("発表前は、参加者・中継画面に順位を送らない", () => {
    const s = endgame();
    run(s, { type: "final/freeze" });
    for (const v of [screenFinal(s), playerFinal(s, "a")]) {
      expect(v).toMatchObject({ frozen: true, revealed: [], nextRank: 5, done: false });
      expect(JSON.stringify(v)).not.toContain("名前a");
    }
    expect(playerFinal(s, "a").myAward).toBeNull();
  });

  it("5位から1位に向けて1つずつ発表する。同順位は一緒に発表する", () => {
    const s = endgame();
    run(s, { type: "final/freeze" }, { type: "final/revealNext" });
    expect(screenFinal(s).revealed.map((r) => r.id)).toEqual(["e"]);
    run(s, { type: "final/revealNext" });
    expect(screenFinal(s).revealed.map((r) => [r.id, r.rank])).toEqual([
      ["e", 5],
      ["c", 3],
      ["d", 3],
    ]);
    expect(playerFinal(s, "c").myAward?.rank).toBe(3);
    expect(playerFinal(s, "a").myAward).toBeNull();
    run(s, { type: "final/revealNext" }, { type: "final/revealNext" });
    expect(screenFinal(s)).toMatchObject({ done: true, nextRank: null });
    expect(playerFinal(s, "a").myAward?.rank).toBe(1);
    expect(() => run(s, { type: "final/revealNext" })).toThrow("すべての順位を発表済み");
    run(s, { type: "final/revealReset" });
    expect(screenFinal(s).revealed).toEqual([]);
  });

  it("表彰枠を超える同点は、抽選の結果を入力するまで発表できない", () => {
    // a〜f がすべて10枚 → 6人が1位の同点で、枠は5人
    const s = sessionWithUsers(["a", "b", "c", "d", "e", "f"], 10);
    run(s, { type: "flow/setScreen", screen: "final" }, { type: "final/freeze" });
    expect(admin(s).tie).toMatchObject({ seats: 5, resolved: null });
    expect(admin(s).tie!.candidates).toHaveLength(6);
    expect(() => run(s, { type: "final/revealNext" })).toThrow("抽選の結果を入力");
    expect(() => run(s, { type: "final/setTieBreak", userIds: ["a", "b"] })).toThrow("ちょうど 5 人");
    run(s, { type: "final/setTieBreak", userIds: ["a", "b", "c", "d", "f"] });
    expect(admin(s).awardees.map((r) => r.id)).toEqual(["a", "b", "c", "d", "f"]);
    run(s, { type: "final/revealNext" });
    expect(screenFinal(s).revealed).toHaveLength(5);
    expect(screenFinal(s).done).toBe(true);
  });

  it("5人に満たなくてもよい（0点の人は表彰しない）", () => {
    const s = sessionWithUsers(["a", "b", "c"], 10);
    run(s, { type: "user/setStatus", userId: "c", status: "eliminated" }, { type: "final/freeze" });
    expect(admin(s).awardees.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("集計を取り消すと、発表もすべて取り消す。集計に入っている人は削除できない", () => {
    const s = endgame();
    run(s, { type: "final/freeze" }, { type: "final/revealNext" });
    expect(() => run(s, { type: "user/delete", userId: "e" })).toThrow("最終集計の順位表");
    run(s, { type: "final/unfreeze" });
    expect(screenFinal(s)).toMatchObject({ frozen: false, revealed: [] });
  });

  it("操作は管理者のみ", () => {
    const s = endgame();
    expect(() => s.dispatch(player("a"), { type: "final/freeze" })).toThrow("管理者のみ");
  });

  it("古い形（勝者を選ぶ方式）の保存データも読める", () => {
    const saved = JSON.parse(JSON.stringify(endgame().state));
    saved.final = { winners: ["a"], announced: true };
    const state = normalizeState(saved);
    expect(state.final).toMatchObject({ includeEliminated: true, frozen: null, revealed: 0 });
  });
});
