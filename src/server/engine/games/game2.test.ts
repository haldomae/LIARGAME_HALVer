import { describe, expect, it } from "vitest";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

describe("密輸ゲーム：チームの名前（2026-12-18）", () => {
  it("チームは「南の国」（0・青）と「北の国」（1・赤）", () => {
    const s = sessionWithUsers(["a"]);
    expect(buildPlayerView(s.state, "a") && buildAdminView(s, new Set()).game2.groups.map((g) => [g.no, g.name])).toEqual([
      [0, "南の国"],
      [1, "北の国"],
    ]);
  });
});

describe("密輸ゲーム：振り分けと人数", () => {
  it("自動の振り分けは勝ち残りで在室している人だけ。開始後はできない", () => {
    const s = sessionWithUsers(["a", "b", "c", "d", "e"]);
    run(s, { type: "user/setStatus", userId: "a", status: "eliminated" }, { type: "user/setLeft", userId: "b", left: true }, { type: "game2/setTeamSize", count: 2 });
    run(s, { type: "game2/autoAssign" });
    expect(Object.keys(s.state.game2.groups).sort()).toEqual(["c", "d", "e"]);
    expect(s.data.logs.at(-1)?.summary).toContain("目安の 2 人ずつと違います");
    run(s, { type: "user/setLeft", userId: "c", left: true });
    expect(buildAdminView(s, new Set()).game2.inactiveMembers).toEqual(["c"]);
    run(s, { type: "game2/setPhase", phase: "playing" });
    expect(() => run(s, { type: "game2/autoAssign" })).toThrow("準備中");
  });
});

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

  it("管理者はメンバーをグループから外せる（外した人は勝敗の確定で敗退しない）", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "flow/setScreen", screen: "game2" }, { type: "game2/assign", userId: "a", group: 0 }, { type: "game2/assign", userId: "b", group: 1 }, { type: "game2/assign", userId: "c", group: 1 });
    run(s, { type: "game2/assign", userId: "c", group: null });
    expect(s.state.game2.groups.c).toBeUndefined();
    const game = buildPlayerView(s.state, "c")!.game;
    if (game.screen !== "game2") throw new Error("game2 のはず");
    expect(game.myGroup).toBeNull();
    run(s, { type: "game2/settle", winner: 0 });
    expect(s.state.users.b?.status).toBe("eliminated");
    expect(s.state.users.c?.status).toBe("active");
  });

  it("プレイヤーはメンバーを外せない", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "game2/assign", userId: "a", group: 0 });
    expect(() => s.dispatch(player("a"), { type: "game2/assign", userId: "a", group: null })).toThrow("管理者のみ");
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

describe("密輸ゲーム：対戦の記録（原作ルール）", () => {
  const OKU = 100_000_000;
  const RULES = { initialCash: 100 * OKU, maxSmuggle: 10 * OKU, penaltyRate: 50, penaltyTo: "smuggled" as const };
  const setup = () => {
    const s = sessionWithUsers(["a", "b", "c", "d"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game2" },
      { type: "game2/assign", userId: "a", group: 0 },
      { type: "game2/assign", userId: "b", group: 0 },
      { type: "game2/assign", userId: "c", group: 1 },
      { type: "game2/assign", userId: "d", group: 1 },
      { type: "game2/setRules", rules: RULES },
      { type: "game2/resetCash" },
      { type: "game2/setTotalTurns", count: 3 },
      { type: "game2/setPhase", phase: "playing" },
    );
    return s;
  };
  /** A（a）が密輸、B（c）が検査 */
  const battle = (trunk: number, decision: "pass" | "doubt", declared = 0, attacker: 0 | 1 = 0) => ({
    type: "game2/recordBattle" as const,
    battle: { attacker, smuggler: attacker === 0 ? "a" : "c", inspector: attacker === 0 ? "c" : "a", trunk, decision, declared },
  });
  const money = (s: ReturnType<typeof setup>) => s.state.game2.amounts.map((x) => [x.cash / OKU, x.smuggled / OKU]);

  it("初期資金100億円・上限10億円・ダウトが外れたら宣言額の50％を密輸額へ、全24回戦（各チーム12回）・1チーム24人が基本", () => {
    const s = sessionWithUsers(["a"]);
    expect(s.state.game2.settings).toEqual({ initialCash: 100 * OKU, maxSmuggle: 10 * OKU, penaltyRate: 50, penaltyTo: "smuggled" });
    expect(s.state.game2).toMatchObject({ totalTurns: 12, teamSize: 24 });
  });

  it("準備中から開始すると、両チームの所持金が初期資金になる", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "game2/assign", userId: "a", group: 0 }, { type: "game2/assign", userId: "b", group: 1 }, { type: "game2/setPhase", phase: "playing" });
    expect(money(s)).toEqual([
      [100, 0],
      [100, 0],
    ]);
  });

  it("全体の回戦番号（第N回戦 / 全M回戦）と延長戦", () => {
    const s = setup();
    run(s, { type: "game2/setTotalTurns", count: 1 });
    const progress = () => buildAdminView(s, new Set()).game2.battles;
    expect(progress()).toMatchObject({ nextBattle: 1, totalBattles: 2 });
    run(s, battle(0, "pass"));
    expect(s.data.logs.at(-1)?.summary).toContain("第1回戦 / 全2回戦");
    expect(() => run(s, { type: "game2/addOvertime" })).toThrow("まだ設定した回数を終えていません");
    run(s, battle(0, "pass", 0, 1));
    run(s, { type: "game2/addOvertime" });
    expect(progress()).toMatchObject({ nextBattle: 3, totalBattles: 4, overtime: 1 });
    expect(s.data.logs.at(-1)?.summary).toContain("延長戦");
  });

  it("パス：中身があれば密輸成功（相手の所持金 → 密輸した側の密輸額）。空ならお金は動かない", () => {
    const s = setup();
    run(s, battle(8.5 * OKU, "pass"));
    expect(money(s)).toEqual([
      [100, 8.5],
      [91.5, 0],
    ]);
    run(s, battle(0, "pass", 0, 1));
    expect(s.state.game2.battles.at(-1)).toMatchObject({ result: "empty", amount: 0, penalty: 0 });
  });

  it("ダウトで宣言額 ≧ 中身：検査成功。中身は密輸した側の所持金から検査した側の所持金へ", () => {
    const s = setup();
    run(s, battle(5 * OKU, "doubt", 6 * OKU));
    expect(money(s)).toEqual([
      [95, 0],
      [105, 0],
    ]);
    expect(s.data.logs.at(-1)?.summary).toContain("北の国（名前c）の検査成功（南の国（名前a）から 5億 を没収）");
  });

  it("ダウトで宣言額 ＜ 中身：密輸成功し、検査した側が宣言額の半額を払う", () => {
    const s = setup();
    run(s, battle(8 * OKU, "doubt", 4 * OKU));
    // 中身8億（B の所持金 → A の密輸額）＋宣言額4億の半額2億（B の所持金 → A の密輸額）
    expect(money(s)).toEqual([
      [100, 10],
      [90, 0],
    ]);
    expect(s.state.game2.battles.at(-1)).toMatchObject({ result: "smuggled", amount: 8 * OKU, penalty: 2 * OKU });
  });

  it("空のトランクにダウト：検査した側が宣言額の半額を払う", () => {
    const s = setup();
    run(s, battle(0, "doubt", 6 * OKU));
    expect(money(s)).toEqual([
      [100, 3],
      [97, 0],
    ]);
    expect(s.state.game2.lastSmuggle).toMatchObject({ kind: "falseDoubt", amount: 3 * OKU });
  });

  it("払う割合と入れ先は管理画面で変えられる（リハーサルで決める）", () => {
    const s = setup();
    run(s, { type: "game2/setRules", rules: { ...RULES, penaltyRate: 100, penaltyTo: "cash" } }, battle(0, "doubt", 2 * OKU));
    expect(money(s)).toEqual([
      [102, 0],
      [98, 0],
    ]);
    run(s, { type: "game2/setRules", rules: { ...RULES, penaltyRate: 0 } }, battle(0, "doubt", 2 * OKU, 1));
    expect(s.state.game2.battles.at(-1)?.penalty).toBe(0);
    expect(() => run(s, { type: "game2/setRules", rules: { ...RULES, penaltyRate: 101 } })).toThrow("0〜100％");
  });

  it("トランクは上限まで。ダウトには宣言額が必要。役割は正しいグループの人だけ", () => {
    const s = setup();
    expect(() => run(s, battle(11 * OKU, "pass"))).toThrow("10億 まで");
    expect(() => run(s, battle(OKU, "doubt", 0))).toThrow("宣言額");
    expect(() => run(s, { type: "game2/recordBattle", battle: { attacker: 0, smuggler: "c", inspector: null, trunk: OKU, decision: "pass", declared: 0 } })).toThrow(
      "密輸役は南の国",
    );
  });

  it("個人の記録（密輸役・検査役）を、管理画面と本人に出す。中継には名前つきの結果を出す", () => {
    const s = setup();
    run(s, battle(8 * OKU, "doubt", 4 * OKU), battle(3 * OKU, "doubt", 5 * OKU, 1));
    const people = buildAdminView(s, new Set()).game2.people;
    expect(people.find((p) => p.id === "a")).toMatchObject({ smuggleCount: 1, smuggleSuccess: 1, smuggledAmount: 8 * OKU, inspectCount: 1, inspectSuccess: 1, gainedAmount: 3 * OKU });
    expect(people.find((p) => p.id === "c")).toMatchObject({ smuggleCount: 1, lostAmount: 3 * OKU, inspectCount: 1, penaltyPaid: 2 * OKU });
    expect(people.find((p) => p.id === "b")).toMatchObject({ smuggleCount: 0, inspectCount: 0 });
    const mine = buildPlayerView(s.state, "a")!.game;
    if (mine.screen !== "game2") throw new Error("game2 のはず");
    expect(mine.myStats?.smuggledAmount).toBe(8 * OKU);
    const screen = buildScreenView(s.state).game;
    if (screen.screen !== "game2") throw new Error("game2 のはず");
    expect(screen.battles.recent[0]).toMatchObject({ smugglerName: "名前c", inspectorName: "名前a", result: "caught" });
    expect(JSON.stringify(screen)).not.toMatch(/"smuggler":|"inspector":/);
  });

  it("両チームの密輸の回数がそろうまで、勝敗を確定できない", () => {
    const s = setup();
    run(s, battle(OKU, "pass"));
    expect(() => run(s, { type: "game2/settle", winner: 0 })).toThrow("対戦回数がそろっていません（南の国 1 回・北の国 0 回）");
    run(s, battle(0, "pass", 0, 1), battle(0, "pass"));
    expect(() => run(s, { type: "game2/settle", winner: 0 })).toThrow("そろっていません");
    run(s, battle(0, "pass", 0, 1), { type: "game2/settle", winner: 0 });
    expect(s.state.users.c?.status).toBe("eliminated");
  });

  it("ターン：1ターン＝両チームが1回ずつ密輸。各チームはターン数を超えて密輸できない（増やせば続けられる）", () => {
    const s = setup();
    const progress = () => {
      const screen = buildScreenView(s.state).game;
      if (screen.screen !== "game2") throw new Error("game2 のはず");
      return screen.battles;
    };
    expect(progress()).toMatchObject({ turn: 0, totalTurns: 3 });
    run(s, battle(0, "pass"));
    expect(progress()).toMatchObject({ turn: 1, counts: [1, 0] });
    run(s, battle(0, "pass", 0, 1), battle(0, "pass"), battle(0, "pass", 0, 1), battle(0, "pass"));
    expect(progress().recent.map((r) => [r.no, r.turn])).toEqual([[5, 3], [4, 2], [3, 2], [2, 1], [1, 1]]);
    expect(() => run(s, battle(0, "pass"))).toThrow("南の国は設定したターン数（3）ぶん密輸しました");
    run(s, battle(0, "pass", 0, 1));
    expect(progress()).toMatchObject({ turn: 3, counts: [3, 3] });
    expect(() => run(s, { type: "game2/setTotalTurns", count: 2 })).toThrow("ターン3まで進んでいます");
    run(s, { type: "game2/setTotalTurns", count: 4 }, battle(0, "pass"));
    expect(progress()).toMatchObject({ turn: 4, totalTurns: 4 });
  });

  it("ターン数の設定は1以上・管理者だけ", () => {
    const s = sessionWithUsers(["a", "c"]);
    run(s, { type: "flow/setScreen", screen: "game2" }, { type: "game2/assign", userId: "a", group: 0 }, { type: "game2/assign", userId: "c", group: 1 });
    expect(() => run(s, { type: "game2/setTotalTurns", count: 0 })).toThrow("1以上");
    expect(() => s.dispatch(player("a"), { type: "game2/setTotalTurns", count: 3 })).toThrow("管理者のみ");
    run(s, { type: "game2/setTotalTurns", count: 3 }, { type: "game2/setPhase", phase: "playing" });
    expect(s.state.game2.phase).toBe("playing");
  });

  it("進行中でないと記録できない", () => {
    const s = setup();
    run(s, { type: "game2/setPhase", phase: "setup" });
    expect(() => run(s, battle(0, "pass"))).toThrow("進行中");
  });
});
