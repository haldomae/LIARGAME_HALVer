import { describe, expect, it } from "vitest";
import { player, run, sessionWithUsers } from "../testing";
import { buildPlayerView, buildScreenView } from "../views";

describe("ゲーム2：密輸ゲーム", () => {
  it("有効なユーザーだけを2グループに均等に振り分ける", () => {
    const s = sessionWithUsers(["a", "b", "c", "d", "e"]);
    run(s, { type: "user/setStatus", userId: "e", status: "eliminated" }, { type: "game2/autoAssign" });
    const groups = s.state.game2.groups;
    expect(Object.keys(groups).sort()).toEqual(["a", "b", "c", "d"]);
    expect(Object.values(groups).filter((g) => g === 0)).toHaveLength(2);
  });

  it("金額は全員に見え、自分のグループもわかる", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game2" },
      { type: "game2/assign", userId: "a", group: 0 },
      { type: "game2/assign", userId: "b", group: 1 },
      { type: "game2/setAmount", group: 0, kind: "cash", amount: 100 },
      { type: "game2/addAmount", group: 1, kind: "smuggled", delta: 30 },
    );
    const game = buildPlayerView(s.state, "a")!.game;
    if (game.screen !== "game2") throw new Error("game2 のはず");
    expect(game.myGroup).toBe(0);
    expect(game.groups[0]?.cash).toBe(100);
    expect(game.groups[1]?.smuggled).toBe(30);
  });

  it("勝利グループを確定すると、負けたグループが敗退する", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "game2/assign", userId: "a", group: 0 }, { type: "game2/assign", userId: "b", group: 1 }, { type: "game2/settle", winner: 0 });
    expect(s.state.users.a?.status).toBe("active");
    expect(s.state.users.b).toMatchObject({ status: "eliminated", eliminatedIn: "game2" });
    expect(s.state.game2.phase).toBe("finished");
  });

  it("プレイヤーは金額を操作できない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.dispatch(player("a"), { type: "game2/setAmount", group: 0, kind: "cash", amount: 1 })).toThrow("管理者のみ");
  });

  it("密輸が成功すると、相手の所持金が減り、同じ額が密輸したグループの密輸額に入る", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game2" },
      { type: "game2/setAmount", group: 1, kind: "cash", amount: 1000 },
      { type: "game2/smuggle", group: 0, amount: 300 },
    );
    expect(s.state.game2.amounts).toEqual([
      { cash: 0, smuggled: 300 },
      { cash: 700, smuggled: 0 },
    ]);
    const screen = buildScreenView(s.state).game;
    if (screen.screen !== "game2") throw new Error("game2 のはず");
    expect(screen.lastSmuggle).toMatchObject({ no: 1, group: 0, amount: 300 });
    run(s, { type: "game2/smuggle", group: 0, amount: 100 });
    expect(s.state.game2.lastSmuggle?.no).toBe(2);
  });

  it("相手の所持金を超える額や、0以下の額は密輸できない", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "game2/setAmount", group: 1, kind: "cash", amount: 100 });
    expect(() => run(s, { type: "game2/smuggle", group: 0, amount: 101 })).toThrow("超える額は密輸できません");
    expect(() => run(s, { type: "game2/smuggle", group: 0, amount: 0 })).toThrow("1以上");
    expect(() => s.dispatch(player("a"), { type: "game2/smuggle", group: 0, amount: 1 })).toThrow("管理者のみ");
    expect(s.state.game2.amounts[1].cash).toBe(100);
  });
});
