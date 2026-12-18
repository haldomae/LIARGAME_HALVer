import { describe, expect, it } from "vitest";
import type { Command } from "../../../shared/commands";
import type { Game1PlayerView, Game1ScreenView } from "../../../shared/games/game1";
import { player, run, sessionWithUsers } from "../testing";
import { normalizeState } from "../state";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";
import type { Session } from "../session";

/** a,b,c を部屋1、d,e を部屋2 に入れ、全員に10票配って投票中にする（使わなかった票は消える設定。繰り越しは別のテストで確かめる） */
function votingSession(): Session {
  const s = sessionWithUsers(["a", "b", "c", "d", "e"]);
  run(
    s,
    { type: "flow/setScreen", screen: "game1" },
    { type: "game1/assign", userId: "a", room: 0 },
    { type: "game1/assign", userId: "b", room: 0 },
    { type: "game1/assign", userId: "c", room: 0 },
    { type: "game1/assign", userId: "d", room: 1 },
    { type: "game1/assign", userId: "e", room: 1 },
    { type: "game1/setBallots", userIds: ["a", "b", "c", "d", "e"], count: 10 },
    { type: "game1/setUnusedMode", mode: "expire" },
    { type: "game1/setTotalTurns", count: 9 },
    { type: "game1/startTurn" },
  );
  return s;
}

function playerGame(s: Session, id: string): Game1PlayerView {
  const game = buildPlayerView(s.state, id)!.game;
  if (game.screen !== "game1") throw new Error("game1 のはず");
  return game;
}

function screenGame(s: Session): Game1ScreenView {
  const game = buildScreenView(s.state).game;
  if (game.screen !== "game1") throw new Error("game1 のはず");
  return game;
}

describe("ゲーム1：英雄ゲーム", () => {
  it("全ユーザーを3部屋に均等に振り分ける", () => {
    const s = sessionWithUsers(["a", "b", "c", "d", "e", "f", "g"]);
    run(s, { type: "game1/autoAssign" });
    const rooms = Object.values(s.state.game1.rooms);
    expect(rooms).toHaveLength(7);
    expect([0, 1, 2].map((no) => rooms.filter((r) => r === no).length).sort()).toEqual([2, 2, 3]);
  });

  it("同じ部屋の自分以外に投票できる。投票は追加だけで、送った票は変更できない", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 4 } });
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 1, c: 3 } });
    expect(s.state.game1.votes.a).toEqual({ b: 5, c: 3 });
    expect(playerGame(s, "a")).toMatchObject({ used: 8, ballots: 10, voted: true });
    expect(playerGame(s, "a").candidates.map((c) => c.id)).toEqual(["b", "c"]);
    // 残り2票を超えては送れない（送った票を減らす方法もない）
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: { c: 3 } })).toThrow("残りの票が足りません（残り：2票");
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: {} })).toThrow("1票以上");
  });

  it("投票先は本人の画面にも送らない（使った票数だけ）。管理画面では見える", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 7 } });
    const mine = JSON.stringify(buildPlayerView(s.state, "a"));
    expect(mine).not.toMatch(/"myVotes"|"votes"/);
    expect(playerGame(s, "a").used).toBe(7);
    expect(buildAdminView(s, new Set()).game1.rooms[0]!.members.find((m) => m.id === "a")?.votes).toEqual({ b: 7 });
  });

  it("ルールに合わない投票はできない", () => {
    const s = votingSession();
    const vote = (votes: Record<string, number>) => s.dispatch(player("a"), { type: "game1/vote", votes });
    expect(() => vote({ a: 1 })).toThrow("自分には投票できません");
    expect(() => vote({ d: 1 })).toThrow("同じチームの人にだけ");
    expect(() => vote({ zzz: 1 })).toThrow("同じチームの人にだけ");
    expect(() => vote({ b: 6, c: 5 })).toThrow("票が足りません");
    expect(() => vote({ b: -1 })).toThrow("0以上の整数");
    expect(() => vote({ b: 1.5 })).toThrow("0以上の整数");
  });

  it("投票中でなければ投票できない", () => {
    const s = votingSession();
    run(s, { type: "game1/close" });
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: { b: 1 } })).toThrow("今は投票できません");
    run(s, { type: "game1/startTurn", }, { type: "flow/setScreen", screen: "waiting" });
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: { b: 1 } })).toThrow("英雄ゲームの時間ではありません");
  });

  it("締切前は他人の投票内容と途中の得票を、プレイヤーと投影画面に送らない", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 7 } });

    const b = playerGame(s, "b");
    expect(b.used).toBe(0);
    expect(b.progress).toEqual({ voted: 1, total: 3 });
    expect(b.ranking.find((r) => r.id === "b")?.total).toBe(0);
    expect(JSON.stringify(b)).not.toContain("7");

    const screen = screenGame(s);
    expect(screen.rooms[0]?.ranking.find((r) => r.id === "b")?.total).toBe(0);
    expect(screen.rooms[0]?.progress).toEqual({ voted: 1, total: 3 });

    // 管理者には途中経過が見える
    const admin = buildAdminView(s, new Set()).game1;
    expect(admin.rooms[0]?.members.find((m) => m.id === "b")?.currentReceived).toBe(7);
  });

  it("締め切るとターンの得票が確定し、累計の多い順（得票上位が先）に並ぶ", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 7, c: 1 } });
    s.dispatch(player("c"), { type: "game1/vote", votes: { b: 2 } });
    run(s, { type: "game1/close" });
    expect(s.state.game1.phase).toBe("result");
    expect(playerGame(s, "a").ranking.map((r) => [r.rank, r.id, r.lastTurn, r.total])).toEqual([
      [1, "b", 9, 9],
      [2, "c", 1, 1],
      [3, "a", 0, 0],
    ]);

    // 次のターンは投票がリセットされ、得票は累計される
    run(s, { type: "game1/startTurn" });
    expect(s.state.game1.turn).toBe(2);
    expect(playerGame(s, "a").used).toBe(0);
    s.dispatch(player("b"), { type: "game1/vote", votes: { a: 5 } });
    run(s, { type: "game1/close" });
    const ranking = screenGame(s).rooms[0]!.ranking;
    expect(ranking.map((r) => [r.rank, r.id, r.lastTurn, r.total])).toEqual([
      [1, "b", 0, 9],
      [2, "a", 5, 5],
      [3, "c", 0, 1],
    ]);
  });

  it("同票は同じ順位になる", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 3, c: 3 } });
    run(s, { type: "game1/close" });
    expect(playerGame(s, "a").ranking.map((r) => [r.rank, r.id])).toEqual([
      [1, "b"],
      [1, "c"],
      [3, "a"],
    ]);
  });

  it("票数を設定していない人には、基本の投票権（15票）が配られる", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/autoAssign" }, { type: "game1/setTotalTurns", count: 9 }, { type: "game1/startTurn" });
    expect(playerGame(s, "a").ballots).toBe(15);
    expect(buildAdminView(s, new Set()).game1.rooms.flatMap((r) => r.members.map((m) => m.ballots))).toEqual([15, 15, 15]);
  });

  it("使わなかった票は、初期値では消滅する（自動で配ることはしない）", () => {
    const s = votingSession();
    expect(playerGame(s, "a").unusedMode).toBe("expire");
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 3 } });
    run(s, { type: "game1/close" });
    expect(s.state.game1.votes.a).toEqual({ b: 3 });
    expect(s.state.game1.votes.b).toBeUndefined();
    expect(s.data.logs.at(-1)?.summary).toContain("消滅");
    run(s, { type: "game1/startTurn" });
    expect(playerGame(s, "a")).toMatchObject({ ballots: 10, carried: 0 });
  });

  it("繰り越しの設定なら、使わなかった票は次の回戦にだけ足される", () => {
    const s = votingSession();
    run(s, { type: "game1/setUnusedMode", mode: "carry" });
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 3 } });
    run(s, { type: "game1/close" }, { type: "game1/startTurn" });
    expect(playerGame(s, "a")).toMatchObject({ ballots: 17, baseBallots: 10, carried: 7 });
    expect(playerGame(s, "b")).toMatchObject({ ballots: 20, carried: 10 });
    // 繰り越した票も使える。使い切れば次の回戦は基本の票数だけ
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 17 } });
    run(s, { type: "game1/close" }, { type: "game1/startTurn" });
    expect(playerGame(s, "a")).toMatchObject({ ballots: 10, carried: 0 });
  });

  it("累計得票の譲渡：別の人へ移す（部屋が違ってもよい）。持っている以上・部屋に入っていない人・勝者確定後はできない", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 6 } });
    run(s, { type: "game1/close" }, { type: "game1/transferVotes", from: "b", to: "c", count: 4 });
    const rank = playerGame(s, "a").ranking;
    expect([rank.find((r) => r.id === "b")?.total, rank.find((r) => r.id === "c")?.total]).toEqual([2, 4]);
    expect(() => run(s, { type: "game1/transferVotes", from: "b", to: "c", count: 3 })).toThrow("2 票しかありません");
    // 別の部屋の人へも譲渡でき、それぞれの部屋の順位に反映される
    run(s, { type: "game1/transferVotes", from: "c", to: "d", count: 1 });
    expect(playerGame(s, "a").ranking.find((r) => r.id === "c")?.total).toBe(3);
    expect(playerGame(s, "d").ranking.find((r) => r.id === "d")?.total).toBe(1);
    run(s, { type: "game1/assign", userId: "e", room: null });
    expect(() => run(s, { type: "game1/transferVotes", from: "d", to: "e", count: 1 })).toThrow("チームに入っていない");
    expect(() => s.dispatch(player("a"), { type: "game1/transferVotes", from: "c", to: "b", count: 1 })).toThrow("管理者のみ");
    run(s, { type: "game1/setWinnersPerRoom", count: 1 }, { type: "game1/settle", winners: ["c", "d"] });
    expect(() => run(s, { type: "game1/transferVotes", from: "c", to: "b", count: 1 })).toThrow("確定した後");
  });

  it("投票権の譲渡（以降も）：配る票を人から人へ移し、次のターン以降も続く。投票中は使っていない票だけ譲渡できる", () => {
    const s = votingSession();
    run(s, { type: "game1/transferBallots", from: "a", to: "b", count: 3, scope: "permanent" });
    expect([playerGame(s, "a").ballots, playerGame(s, "b").ballots]).toEqual([7, 13]);
    // 投票中は、すでに使った票より投票権を少なくできない
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 5 } });
    expect(() => run(s, { type: "game1/transferBallots", from: "a", to: "c", count: 3, scope: "permanent" })).toThrow("まだ使っていない 2 票まで");
    run(s, { type: "game1/transferBallots", from: "a", to: "c", count: 2, scope: "permanent" });
    expect(playerGame(s, "a").ballots).toBe(5);
    expect(() => run(s, { type: "game1/transferBallots", from: "a", to: "c", count: 6, scope: "permanent" })).toThrow("まだ使っていない 0 票まで");
    expect(() => run(s, { type: "game1/transferBallots", from: "a", to: "a", count: 1, scope: "permanent" })).toThrow("同じ人");
    expect(() => s.dispatch(player("a"), { type: "game1/transferBallots", from: "b", to: "a", count: 1, scope: "permanent" })).toThrow("管理者のみ");
    // 次のターンも譲渡後の票数が配られる
    run(s, { type: "game1/close" }, { type: "game1/startTurn" });
    expect([playerGame(s, "a").ballots, playerGame(s, "b").ballots, playerGame(s, "c").ballots]).toEqual([5, 13, 12]);
  });

  it("投票権の譲渡（この回戦だけ）：投票中なら今の回戦だけ、締切後なら次の回戦だけ増減する", () => {
    const s = votingSession();
    run(s, { type: "game1/transferBallots", from: "a", to: "b", count: 4, scope: "turn" });
    expect(playerGame(s, "a")).toMatchObject({ ballots: 6, baseBallots: 10, turnBonus: -4 });
    expect(playerGame(s, "b")).toMatchObject({ ballots: 14, turnBonus: 4 });
    run(s, { type: "game1/close" });
    // 締め切ると元に戻る（繰り越しとは別）
    expect([playerGame(s, "a").ballots, playerGame(s, "b").ballots]).toEqual([10, 10]);
    // 締切後に譲渡すると、次の回戦だけに使われる
    run(s, { type: "game1/transferBallots", from: "c", to: "a", count: 2, scope: "turn" }, { type: "game1/startTurn" });
    expect([playerGame(s, "a").ballots, playerGame(s, "c").ballots]).toEqual([12, 8]);
    expect(s.data.logs.at(-2)?.summary).toContain("次の回戦（ターン2）だけ");
    run(s, { type: "game1/close" }, { type: "game1/startTurn" });
    expect([playerGame(s, "a").ballots, playerGame(s, "c").ballots]).toEqual([10, 10]);
    // マイナスの票数にはできない
    expect(() => run(s, { type: "game1/transferBallots", from: "a", to: "b", count: 11, scope: "turn" })).toThrow("10 票しかありません");
  });

  it("決選投票：境界で同票の人だけが投票先になり、得票は累計に足す。回戦数には数えない", () => {
    const s = sessionWithUsers(["a", "b", "c", "d", "e"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game1" },
      ...["a", "b", "c", "d"].map((id) => ({ type: "game1/assign" as const, userId: id, room: 0 as const })),
      { type: "game1/assign", userId: "e", room: 1 },
      { type: "game1/setWinnersPerRoom", count: 2 },
      { type: "game1/setTotalTurns", count: 1 },
      { type: "game1/startTurn" },
    );
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 5, c: 2, d: 2 } });
    run(s, { type: "game1/close" });
    expect(s.state.game1.tieMode).toBe("runoff");
    run(s, { type: "game1/setTieMode", mode: "manual" });
    expect(() => run(s, { type: "game1/startRunoff" })).toThrow("運営が選ぶ");
    run(s, { type: "game1/setTieMode", mode: "runoff" }, { type: "game1/startRunoff" });
    expect(s.state.game1.turn).toBe(1);
    // 票数は初期値では通常の回戦と同じ（基本の投票権）
    expect(playerGame(s, "a")).toMatchObject({ runoff: true, ballots: 15 });
    expect(playerGame(s, "a").candidates.map((c) => c.id)).toEqual(["c", "d"]);
    // 同票の人がいない教室は投票しない
    expect(playerGame(s, "e").candidates).toEqual([]);
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: { b: 1 } })).toThrow("同票になった人");
    s.dispatch(player("a"), { type: "game1/vote", votes: { d: 1 } });
    run(s, { type: "game1/close" });
    expect(buildAdminView(s, new Set()).game1.rooms[0]).toMatchObject({ suggestedWinners: ["b", "d"], tiedAtBoundary: [] });
    // 決選投票の結果は通常の回戦と分けて持ち、累計得票は変えない（同じ累計の人の順位にだけ使う）
    expect([s.state.game1.results.length, s.state.game1.runoffResults.length]).toEqual([1, 1]);
    const d = playerGame(s, "a").ranking.find((r) => r.id === "d")!;
    expect([d.total, d.runoffVotes, d.rank]).toEqual([2, 1, 2]);
    expect(playerGame(s, "a").ranking.find((r) => r.id === "c")?.rank).toBe(3);
    expect(() => run(s, { type: "game1/startRunoff" })).toThrow("同票になっている人はいません");
  });

  it("勝者の候補：得票上位から勝者の人数ぶんを管理者に提示する", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 7, c: 3 } });
    s.dispatch(player("d"), { type: "game1/vote", votes: { e: 1 } });
    run(s, { type: "game1/close" });
    // 勝者の人数が未設定なら候補なし
    run(s, { type: "game1/setWinnersPerRoom", count: 0 });
    expect(buildAdminView(s, new Set()).game1.rooms[0]?.suggestedWinners).toEqual([]);
    run(s, { type: "game1/setWinnersPerRoom", count: 2 });
    const rooms = buildAdminView(s, new Set()).game1.rooms;
    expect(rooms[0]).toMatchObject({ suggestedWinners: ["b", "c"], tiedAtBoundary: [], tiedSeats: 0 });
    // 部屋の人数が勝者の人数以下なら全員が候補
    expect(rooms[1]).toMatchObject({ suggestedWinners: ["e", "d"], tiedAtBoundary: [] });
  });

  it("勝者の候補：境界が同票で決まらないときは、同票の人を示して管理者に判断を任せる", () => {
    const s = sessionWithUsers(["a", "b", "c", "d"]);
    run(
      s,
      { type: "flow/setScreen", screen: "game1" },
      ...["a", "b", "c", "d"].map((id) => ({ type: "game1/assign" as const, userId: id, room: 0 as const })),
      { type: "game1/setUnusedMode", mode: "expire" },
      { type: "game1/setTotalTurns", count: 9 },
      { type: "game1/startTurn" },
    );
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 5, c: 2, d: 2 } });
    run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 2 });
    const room = buildAdminView(s, new Set()).game1.rooms[0]!;
    expect(room).toMatchObject({ suggestedWinners: ["b"], tiedAtBoundary: ["c", "d"], tiedSeats: 1 });
    // 管理者が同票の中から選べば確定できる
    run(s, { type: "game1/settle", winners: ["b", "d"] }, { type: "game1/announce" });
    expect(s.state.users.c?.status).toBe("eliminated");
    expect(s.state.users.d?.status).toBe("active");
  });

  it("票数は人ごとに設定でき、管理者は得票を直接操作できる", () => {
    const s = votingSession();
    run(s, { type: "game1/setBallots", userIds: ["a"], count: 3 });
    expect(() => s.dispatch(player("a"), { type: "game1/vote", votes: { b: 4 } })).toThrow("残りの票が足りません");
    expect(playerGame(s, "b").ballots).toBe(10);

    run(s, { type: "game1/adjustVotes", userId: "b", delta: 5 }, { type: "game1/adjustVotes", userId: "b", delta: -2 });
    expect(playerGame(s, "a").ranking.find((r) => r.id === "b")?.total).toBe(3);
    run(s, { type: "game1/setTotal", userId: "b", total: 20 });
    expect(playerGame(s, "a").ranking.find((r) => r.id === "b")?.total).toBe(20);
  });

  it("投票中に部屋を移ると、その人の投票とその人への投票が取り消される", () => {
    const s = votingSession();
    s.dispatch(player("a"), { type: "game1/vote", votes: { b: 3, c: 2 } });
    s.dispatch(player("b"), { type: "game1/vote", votes: { c: 1 } });
    run(s, { type: "game1/assign", userId: "b", room: 1 });
    expect(s.state.game1.votes).toEqual({ a: { c: 2 } });
  });

  it("勝者を発表すると、部屋にいるそれ以外のユーザーが敗退する", () => {
    const s = votingSession();
    run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 1 }, { type: "game1/settle", winners: ["a", "d"] });
    // 確定しただけでは、まだ誰も敗退しない
    for (const id of ["a", "b", "c", "d", "e"]) expect(s.state.users[id]?.status).toBe("active");
    run(s, { type: "game1/announce" });
    expect(s.state.users.a?.status).toBe("active");
    expect(s.state.users.d?.status).toBe("active");
    for (const id of ["b", "c", "e"]) expect(s.state.users[id]).toMatchObject({ status: "eliminated", eliminatedIn: "game1" });
    expect(s.state.game1.phase).toBe("finished");
    expect(playerGame(s, "a").ranking.find((r) => r.id === "a")?.winner).toBe(true);
  });

  it("プレイヤーは管理者の操作をできない", () => {
    const s = votingSession();
    expect(() => s.dispatch(player("a"), { type: "game1/setBallots", userIds: ["a"], count: 99 })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game1/settle", winners: ["a"] })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game1/announce" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game1/setUnusedMode", mode: "carry" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game1/close" })).toThrow("管理者のみ");
  });

  it("管理者は投票できない", () => {
    const s = votingSession();
    expect(() => run(s, { type: "game1/vote", votes: { b: 1 } })).toThrow("プレイヤーのみ");
  });

  it("勝者の人数が未設定、または部屋ごとの人数に合わないと勝者を確定できない", () => {
    const s = votingSession();
    run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 0 });
    expect(() => run(s, { type: "game1/settle", winners: ["a", "d"] })).toThrow("勝者の人数");
    run(s, { type: "game1/setWinnersPerRoom", count: 1 });
    expect(() => run(s, { type: "game1/settle", winners: ["a"] })).toThrow("チーム小の勝者が 0 人です");
    expect(() => run(s, { type: "game1/settle", winners: ["a", "b", "d"] })).toThrow("チーム黄の勝者が 2 人です");
    expect(s.state.users.c?.status).toBe("active");
    expect(s.state.game1.phase).toBe("result");
  });

  it("勝者の発表後、プレイヤーには自分の勝ち負けが届く（確定前・発表前は null）", () => {
    const s = votingSession();
    run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 1 });
    expect(playerGame(s, "a").myResult).toBeNull();
    run(s, { type: "game1/settle", winners: ["a", "d"] });
    expect(playerGame(s, "a").myResult).toBeNull();
    run(s, { type: "game1/announce" });
    expect(playerGame(s, "a").myResult).toBe("winner");
    expect(playerGame(s, "b").myResult).toBe("loser");
  });

  describe("勝者の確定と発表", () => {
    function settled(): Session {
      const s = votingSession();
      s.dispatch(player("b"), { type: "game1/vote", votes: { a: 4, c: 1 } });
      run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 1 }, { type: "game1/settle", winners: ["a", "d"] });
      return s;
    }

    it("発表前は、勝者を参加者・投影用画面のデータに入れない（敗退も、自分の勝ち負けも送らない）", () => {
      const s = settled();
      for (const id of ["a", "b", "c", "d", "e"]) {
        const v = buildPlayerView(s.state, id)!;
        expect(v.me.status).toBe("active");
        expect(v.medals.every((m) => m.valid)).toBe(true);
        const g = playerGame(s, id);
        expect(g).toMatchObject({ phase: "finished", announced: false, myResult: null });
        expect(g.ranking.every((r) => !r.winner)).toBe(true);
      }
      const sc = screenGame(s);
      expect(sc.announced).toBe(false);
      expect(sc.rooms.flatMap((r) => r.ranking).every((r) => !r.winner)).toBe(true);
      expect(JSON.stringify(buildScreenView(s.state))).not.toMatch(/"winner":true|"winners"/);
      expect(JSON.stringify(buildPlayerView(s.state, "a"))).not.toMatch(/"winner":true|"winners"|"eliminated"/);
      // 管理者には確定した勝者が見える
      const admin = buildAdminView(s, new Set()).game1;
      expect(admin).toMatchObject({ winners: ["a", "d"], announced: false });
      expect(admin.rooms[0]!.members.find((m) => m.id === "a")?.winner).toBe(true);
    });

    it("発表前なら勝者を変更でき、発表で一斉に公開される", () => {
      const s = settled();
      run(s, { type: "game1/settle", winners: ["b", "e"] });
      expect(s.state.game1.winners).toEqual(["b", "e"]);
      run(s, { type: "game1/announce" });
      expect(playerGame(s, "b")).toMatchObject({ announced: true, myResult: "winner" });
      expect(playerGame(s, "a").myResult).toBe("loser");
      expect(screenGame(s).rooms[0]!.ranking.find((r) => r.id === "b")?.winner).toBe(true);
      expect(buildPlayerView(s.state, "a")!.me.status).toBe("eliminated");
    });

    it("発表後は勝者を変更できない。二重の発表・確定前の発表もできない", () => {
      const s = votingSession();
      run(s, { type: "game1/close" }, { type: "game1/setWinnersPerRoom", count: 1 });
      expect(() => run(s, { type: "game1/announce" })).toThrow("先に勝者を確定");
      run(s, { type: "game1/settle", winners: ["a", "d"] }, { type: "game1/announce" });
      expect(() => run(s, { type: "game1/announce" })).toThrow("発表済み");
      expect(() => run(s, { type: "game1/settle", winners: ["b", "e"] })).toThrow("発表済み");
    });

    it("発表済みのままフェーズを戻すことはできない（敗退だけが残る不整合を防ぐ）。未発表なら戻せる", () => {
      const s = settled();
      run(s, { type: "game1/announce" });
      for (const phase of ["setup", "voting", "result"] as const) {
        expect(() => run(s, { type: "game1/setPhase", phase })).toThrow("先に「発表を取り消す」");
      }
      expect(s.state.game1).toMatchObject({ phase: "finished", announced: true, winners: ["a", "d"] });
      run(s, { type: "game1/cancelAnnounce" }, { type: "game1/setPhase", phase: "result" });
      expect(s.state.game1).toMatchObject({ phase: "result", winners: [], announced: false, announcement: null });
      for (const id of ["a", "b", "c", "d", "e"]) expect(s.state.users[id]?.status).toBe("active");
    });

    describe("発表の取り消し", () => {
      it("発表直前の敗退状態・メダルの状態に戻り、確定済み・未発表になる", () => {
        const s = settled();
        const before = structuredClone(s.state);
        const medalsBefore = buildPlayerView(s.state, "b")!.medals;
        run(s, { type: "game1/announce" });
        expect(buildPlayerView(s.state, "a")!.medals.find((m) => m.ownerId === "b")?.valid ?? false).toBe(false);
        run(s, { type: "game1/cancelAnnounce" });
        expect(s.state.users).toEqual(before.users);
        expect(s.state.medals).toEqual(before.medals);
        expect(buildPlayerView(s.state, "b")!.medals).toEqual(medalsBefore);
        expect(s.state.game1).toMatchObject({ phase: "finished", winners: ["a", "d"], announced: false, announcement: null });
        expect(playerGame(s, "b")).toMatchObject({ announced: false, myResult: null });
        expect(screenGame(s).rooms.flatMap((r) => r.ranking).every((r) => !r.winner)).toBe(true);
        // 確定し直して、もう一度発表できる
        run(s, { type: "game1/settle", winners: ["b", "e"] }, { type: "game1/announce" });
        expect(s.state.users.a?.status).toBe("eliminated");
        expect(s.state.users.b?.status).toBe("active");
      });

      it("他のゲームや手動で既に敗退していた人は、取り消しても敗退のまま", () => {
        const s = settled();
        s.state.users.c!.status = "eliminated";
        s.state.users.c!.eliminatedIn = "game3";
        run(s, { type: "user/setStatus", userId: "e", status: "eliminated" });
        run(s, { type: "game1/announce" });
        expect(s.state.game1.announcement?.eliminated).toEqual(["b"]);
        run(s, { type: "game1/cancelAnnounce" });
        expect(s.state.users.b).toMatchObject({ status: "active", eliminatedIn: null });
        expect(s.state.users.c).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
        expect(s.state.users.e).toMatchObject({ status: "eliminated", eliminatedIn: "manual" });
      });

      it("発表の後に管理者が手で状態を変えた人は、その状態を優先する", () => {
        const s = settled();
        run(s, { type: "game1/announce" }, { type: "user/setStatus", userId: "b", status: "active" }, { type: "user/setStatus", userId: "c", status: "eliminated" });
        run(s, { type: "game1/cancelAnnounce" });
        expect(s.state.users.b?.status).toBe("active");
        expect(s.state.users.c).toMatchObject({ status: "eliminated", eliminatedIn: "manual" });
        expect(s.state.users.e?.status).toBe("active");
      });

      it("次のゲームへ進んだ後は取り消せない", () => {
        for (const next of [
          { type: "flow/setScreen", screen: "game2" },
          { type: "flow/setScreen", screen: "game3" },
          { type: "flow/setScreen", screen: "final" },
          { type: "game2/autoAssign" },
          { type: "game3/setOwner", userId: null },
        ] satisfies Command[]) {
          const s = settled();
          run(s, { type: "game1/announce" }, next);
          expect(() => run(s, { type: "game1/cancelAnnounce" }), next.type).toThrow("次のゲームへ進んだため");
          expect(buildAdminView(s, new Set()).game1.cancelBlockedReason).toContain("次のゲーム");
          expect(s.state.users.b?.status).toBe("eliminated");
        }
      });

      it("待機画面への切り替え・メダルの操作では取り消せなくならない", () => {
        const s = settled();
        run(s, { type: "game1/announce" }, { type: "flow/setScreen", screen: "waiting" }, { type: "medal/transfer", from: "a", to: "d", owner: "a", count: 1 });
        expect(buildAdminView(s, new Set()).game1.cancelBlockedReason).toBeNull();
        run(s, { type: "game1/cancelAnnounce" });
        expect(s.state.users.b?.status).toBe("active");
        // メダルの移動は取り消さない（発表とは別の操作のため）
        expect(s.state.medals.holdings.d?.a).toBe(1);
      });

      it("発表前・記録のない古いデータ・プレイヤーからは取り消せない", () => {
        const s = settled();
        expect(() => run(s, { type: "game1/cancelAnnounce" })).toThrow("まだ発表していません");
        run(s, { type: "game1/announce" });
        expect(() => s.dispatch(player("a"), { type: "game1/cancelAnnounce" })).toThrow("管理者のみ");
        const saved = structuredClone(s.state) as unknown as { game1: Record<string, unknown> };
        delete saved.game1.announcement;
        const old = normalizeState(saved);
        expect(old.game1.announcement).toBeNull();
        s.data.state = old;
        expect(() => run(s, { type: "game1/cancelAnnounce" })).toThrow("記録がない");
      });

      it("取り消しの記録は保存データから読み込み直しても残る", () => {
        const s = settled();
        run(s, { type: "game1/announce" });
        const loaded = normalizeState(structuredClone(s.state));
        expect(loaded.game1.announcement).toEqual({ eliminated: ["b", "c", "e"], locked: false });
      });
    });

    it("発表の状態は保存データから読み込み直しても変わらない", () => {
      const s = settled();
      expect(normalizeState(structuredClone(s.state)).game1).toMatchObject({ announced: false, winners: ["a", "d"] });
      run(s, { type: "game1/announce" });
      expect(normalizeState(structuredClone(s.state)).game1.announced).toBe(true);
    });

    it("発表の機能がなかった頃の、勝者確定済みのデータは発表済みとして読み込む", () => {
      const s = settled();
      const saved = structuredClone(s.state) as unknown as { game1: Record<string, unknown> };
      delete saved.game1.announced;
      expect(normalizeState(saved).game1.announced).toBe(true);
      saved.game1.phase = "result";
      expect(normalizeState(saved).game1.announced).toBe(false);
    });
  });

  it("設定の変更は管理者のみ", () => {
    const s = votingSession();
    expect(() => s.dispatch(player("a"), { type: "game1/setWinnersPerRoom", count: 1 })).toThrow("管理者のみ");
  });
});

describe("英雄ゲーム：ターン数", () => {
  it("開始前に決めたターン数を超えて投票を始められない（初期値は7回戦）", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/autoAssign" });
    expect(s.state.game1.totalTurns).toBe(7);
    expect(() => run(s, { type: "game1/setTotalTurns", count: 0 })).toThrow("1以上");
    expect(() => s.dispatch(player("a"), { type: "game1/setTotalTurns", count: 2 })).toThrow("管理者のみ");
    run(s, { type: "game1/setTotalTurns", count: 2 });
    run(s, { type: "game1/startTurn" }, { type: "game1/close" }, { type: "game1/startTurn" }, { type: "game1/close" });
    expect(() => run(s, { type: "game1/startTurn" })).toThrow("ターン数（2）に達しています");
    run(s, { type: "game1/setTotalTurns", count: 3 }, { type: "game1/startTurn" });
    expect(s.state.game1.turn).toBe(3);
    expect(() => run(s, { type: "game1/setTotalTurns", count: 2 })).toThrow("3 以上");
    const screen = buildScreenView(s.state).game;
    if (screen.screen !== "game1") throw new Error("game1 のはず");
    expect(screen).toMatchObject({ turn: 3, totalTurns: 3 });
  });
});
