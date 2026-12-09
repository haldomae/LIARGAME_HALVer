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

describe("密輸ゲーム：対戦の記録", () => {
  const OKU = 100_000_000;
  const setup = () => {
    const s = sessionWithUsers(["a", "b", "c", "d"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game2" },
      { type: "game2/assign", userId: "a", group: 0 },
      { type: "game2/assign", userId: "b", group: 0 },
      { type: "game2/assign", userId: "c", group: 1 },
      { type: "game2/assign", userId: "d", group: 1 },
      { type: "game2/setRules", initialCash: 100 * OKU, maxSmuggle: 10 * OKU, regularBattles: 4 },
      { type: "game2/resetCash" },
      { type: "game2/setPhase", phase: "playing" },
    );
    return s;
  };

  it("初期資金は100億円・上限10億円・通常戦24回が基本", () => {
    const s = sessionWithUsers(["a"]);
    expect(s.state.game2.settings).toEqual({ initialCash: 100 * OKU, maxSmuggle: 10 * OKU, regularBattles: 24 });
  });

  it("密輸成功は既存の計算どおりにお金が動き、検査成功はお金が動かない", () => {
    const s = setup();
    run(s, { type: "game2/recordBattle", attacker: 0, result: "smuggled", amount: 8.5 * OKU });
    expect(s.state.game2.amounts[1].cash).toBe(91.5 * OKU);
    expect(s.state.game2.amounts[0].smuggled).toBe(8.5 * OKU);
    run(s, { type: "game2/recordBattle", attacker: 1, result: "caught", amount: 5 * OKU });
    expect(s.state.game2.amounts[0].cash).toBe(100 * OKU);
    expect(s.state.game2.amounts[1].smuggled).toBe(0);
    const screen = buildScreenView(s.state).game;
    if (screen.screen !== "game2") throw new Error("game2 のはず");
    expect(screen.battles).toMatchObject({ total: 2, counts: [1, 1], extra: false });
    expect(screen.battles.recent[0]).toMatchObject({ no: 2, attacker: 1, result: "caught", amount: 0 });
    expect(screen.lastSmuggle).toMatchObject({ kind: "caught", group: 1 });
    expect(s.data.logs.at(-1)?.summary).toContain("Aグループの検査成功");
  });

  it("1回の密輸は上限まで。相手の所持金を超える密輸もできない", () => {
    const s = setup();
    expect(() => run(s, { type: "game2/recordBattle", attacker: 0, result: "smuggled", amount: 11 * OKU })).toThrow("10億円 まで");
    expect(() => run(s, { type: "game2/recordBattle", attacker: 0, result: "smuggled", amount: 0 })).toThrow("1円以上");
  });

  it("両チームの密輸の回数がそろうまで、勝敗を確定できない（延長戦も同じ）", () => {
    const s = setup();
    run(s, { type: "game2/recordBattle", attacker: 0, result: "smuggled", amount: OKU });
    expect(() => run(s, { type: "game2/settle", winner: 0 })).toThrow("対戦回数がそろっていません（Aグループ 1 回・Bグループ 0 回）");
    run(
      s,
      { type: "game2/recordBattle", attacker: 1, result: "caught", amount: 0 },
      { type: "game2/recordBattle", attacker: 0, result: "caught", amount: 0 },
      { type: "game2/recordBattle", attacker: 1, result: "caught", amount: 0 },
      { type: "game2/recordBattle", attacker: 0, result: "caught", amount: 0 },
    );
    const screen = buildScreenView(s.state).game;
    if (screen.screen !== "game2") throw new Error("game2 のはず");
    expect(screen.battles.extra).toBe(true);
    expect(screen.battles.recent[0]?.extra).toBe(true);
    expect(() => run(s, { type: "game2/settle", winner: 0 })).toThrow("そろっていません");
    run(s, { type: "game2/recordBattle", attacker: 1, result: "caught", amount: 0 }, { type: "game2/settle", winner: 0 });
    expect(s.state.users.c?.status).toBe("eliminated");
  });

  it("進行中でないと記録できない。通常戦の対戦数は偶数", () => {
    const s = setup();
    run(s, { type: "game2/setPhase", phase: "setup" });
    expect(() => run(s, { type: "game2/recordBattle", attacker: 0, result: "caught", amount: 0 })).toThrow("進行中");
    expect(() => run(s, { type: "game2/setRules", initialCash: OKU, maxSmuggle: OKU, regularBattles: 23 })).toThrow("偶数");
  });
});
