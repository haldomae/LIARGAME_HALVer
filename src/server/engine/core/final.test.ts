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

/** a のメダルだけが有効に残った状態（b, c は敗退）。a を b が多く持っている */
function endgame(): Session {
  const s = sessionWithUsers(["a", "b", "c"], 10);
  run(
    s,
    { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 6 },
    { type: "medal/transfer", from: "a", to: "c", owner: "a", count: 1 },
    { type: "user/setStatus", userId: "b", status: "eliminated" },
    { type: "user/setStatus", userId: "c", status: "eliminated" },
  );
  return s;
}

describe("最終結果", () => {
  it("今のメダルの状況から、有効なメダルの種類と勝者の候補（有効なメダルの多い順）を出す", () => {
    const final = buildAdminView(endgame(), new Set()).final;
    expect(final.validMedalTypes).toEqual([{ ownerId: "a", ownerName: "名前a", total: 10 }]);
    // 敗退者でも、有効なメダルを持っていれば候補に出る
    expect(final.candidates.map((c) => [c.id, c.validCount, c.rank, c.active])).toEqual([
      ["b", 6, 1, false],
      ["a", 3, 2, true],
      ["c", 1, 3, false],
    ]);
  });

  it("同数は同じ順位になる", () => {
    const s = sessionWithUsers(["a", "b", "c"], 5);
    run(s, { type: "medal/set", holder: "c", owner: "c", count: 1 });
    expect(buildAdminView(s, new Set()).final.candidates.map((c) => c.rank)).toEqual([1, 1, 3]);
  });

  it("勝者を確定・追加・変更・取り消しできる（作成順に並ぶ）", () => {
    const s = endgame();
    run(s, { type: "final/setWinners", userIds: ["b"] });
    run(s, { type: "final/setWinners", userIds: ["c", "b", "b"] });
    expect(s.state.final.winners).toEqual(["b", "c"]);
    expect(buildAdminView(s, new Set()).final.winners).toMatchObject([
      { id: "b", name: "名前b", validCount: 6 },
      { id: "c", name: "名前c", validCount: 1 },
    ]);
    run(s, { type: "final/setWinners", userIds: [] });
    expect(s.state.final.winners).toEqual([]);
    expect(() => run(s, { type: "final/setWinners", userIds: ["zzz"] })).toThrow("存在しません");
  });

  it("勝者は、発表した後に「最終結果」の画面にしたときだけプレイヤーと投影用画面に送る", () => {
    const s = endgame();
    run(s, { type: "final/setWinners", userIds: ["b"] });
    expect(JSON.stringify(buildPlayerView(s.state, "a"))).not.toContain("winners");
    expect(JSON.stringify(buildScreenView(s.state))).not.toContain("winners");
    run(s, { type: "flow/setScreen", screen: "final" });
    // 確定しただけ（発表前）は送らない
    expect(playerFinal(s, "b")).toEqual({ screen: "final", winners: [], amIWinner: false });
    expect(screenFinal(s).winners).toEqual([]);
    expect(JSON.stringify(buildPlayerView(s.state, "a")!.game)).not.toContain("名前b");
    expect(JSON.stringify(buildScreenView(s.state).game)).not.toContain("名前b");
    run(s, { type: "final/announce" });
    expect(playerFinal(s, "b")).toMatchObject({ amIWinner: true, winners: [{ name: "名前b" }] });
    expect(playerFinal(s, "a").amIWinner).toBe(false);
    expect(screenFinal(s).winners.map((w) => w.name)).toEqual(["名前b"]);
    expect(buildPlayerView(s.state, "a")!.rule.title).toBe("最終結果");
  });

  it("削除されたユーザーは勝者の表示から外れる", () => {
    const s = endgame();
    run(s, { type: "final/setWinners", userIds: ["b", "c"] }, { type: "user/delete", userId: "c" });
    expect(s.state.final.winners).toEqual(["b"]);
  });

  it("発表後は勝者を変更できず、発表を取り消すと「まもなく発表」に戻って変更できる", () => {
    const s = endgame();
    expect(() => run(s, { type: "final/announce" })).toThrow("先に勝者を確定");
    run(s, { type: "flow/setScreen", screen: "final" }, { type: "final/setWinners", userIds: ["b"] }, { type: "final/announce" });
    expect(() => run(s, { type: "final/announce" })).toThrow("発表済み");
    expect(() => run(s, { type: "final/setWinners", userIds: ["c"] })).toThrow("発表済み");
    run(s, { type: "final/cancelAnnounce" });
    expect(screenFinal(s).winners).toEqual([]);
    run(s, { type: "final/setWinners", userIds: ["c"] }, { type: "final/announce" });
    expect(screenFinal(s).winners.map((w) => w.name)).toEqual(["名前c"]);
    expect(() => run(s, { type: "final/cancelAnnounce" }, { type: "final/cancelAnnounce" })).toThrow("まだ発表していません");
  });

  it("発表の機能がなかった頃の、勝者確定済みのデータは発表済みとして読み込む", () => {
    const s = endgame();
    run(s, { type: "final/setWinners", userIds: ["b"] });
    const saved = structuredClone(s.state) as unknown as { final: Record<string, unknown> };
    expect(normalizeState(structuredClone(saved)).final.announced).toBe(false);
    delete saved.final.announced;
    expect(normalizeState(saved).final.announced).toBe(true);
  });

  it("プレイヤーは勝者を確定・発表できない", () => {
    const s = endgame();
    expect(() => s.dispatch(player("a"), { type: "final/setWinners", userIds: ["a"] })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "final/announce" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "final/cancelAnnounce" })).toThrow("管理者のみ");
  });
});
