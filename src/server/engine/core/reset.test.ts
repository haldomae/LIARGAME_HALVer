import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../../../shared/rules";
import { createSessionData } from "../session";
import { createInitialState } from "../state";
import { createGame1State } from "../games/game1";
import { createGame3State } from "../games/game3";
import { player, run, sessionWithUsers } from "../testing";

/** ゲームを少し進め、ルールも変えたセッション */
function playedSession() {
  const s = sessionWithUsers(["a", "b", "c"], 10);
  run(
    s,
    { type: "rules/set", screen: "game1", title: "変えた", body: "変えた" },
    { type: "game1/autoAssign" },
    { type: "game1/setBallots", userIds: ["a"], count: 5 },
    { type: "game3/setOwner", userId: "a" },
    { type: "user/setStatus", userId: "b", status: "eliminated" },
    { type: "medal/setTradingClosed", closed: true },
    { type: "final/freeze" },
    { type: "flow/setScreen", screen: "game3" },
  );
  return s;
}

describe("リセット", () => {
  it("ゲームのリセットはそのゲームのデータだけを初期状態に戻す（敗退の状態や他のゲームは変えない）", () => {
    const s = playedSession();
    run(s, { type: "reset/game", game: "game1" });
    expect(s.state.game1).toEqual(createGame1State());
    expect(s.state.game3.ownerId).toBe("a");
    expect(s.state.users.b?.status).toBe("eliminated");
    run(s, { type: "reset/game", game: "game3" });
    expect(s.state.game3).toEqual(createGame3State());
  });

  it("ユーザーのリセットは全ユーザー・メダル・全ゲーム・最終結果を消し、ルール・初期枚数・操作ログ・画面は残す", () => {
    const s = playedSession();
    const logCount = s.data.logs.length;
    run(s, { type: "reset/users" });
    const init = createInitialState();
    expect(s.state.users).toEqual({});
    expect(s.state.userOrder).toEqual([]);
    expect(s.state.medals).toMatchObject({ initialCount: 10, holdings: {}, published: null, trades: [] });
    expect(s.state.auth.credentials).toEqual({});
    expect([s.state.game1, s.state.game2, s.state.game3, s.state.final]).toEqual([init.game1, init.game2, init.game3, init.final]);
    expect(s.state.rules.game1.title).toBe("変えた");
    expect(s.state.screen).toBe("game3");
    expect(s.data.logs.length).toBe(logCount + 1);
  });

  it("操作ログのリセットはログだけを消す（リセットしたことは記録する）", () => {
    const s = playedSession();
    const before = structuredClone(s.state);
    run(s, { type: "reset/logs" });
    expect(s.data.logs.map((l) => l.commandType)).toEqual(["reset/logs"]);
    expect(s.state).toEqual(before);
  });

  it("全体のリセットはすべてのデータと設定を最初の状態に戻す", () => {
    const s = playedSession();
    run(s, { type: "reset/all" });
    const fresh = createSessionData();
    expect(s.state).toEqual(fresh.state);
    expect(s.state.rules.game1).toEqual(DEFAULT_RULES.game1);
    expect(s.data.logs.map((l) => l.commandType)).toEqual(["reset/all"]);
  });

  it("消したデータが取り消し用の履歴に残らない（リセットは取り消せない）", () => {
    for (const cmd of [{ type: "reset/game", game: "game1" }, { type: "reset/logs" }, { type: "reset/users" }, { type: "reset/all" }] as const) {
      const s = playedSession();
      expect(s.canUndo).toBe(true);
      run(s, cmd);
      expect(s.data.history).toEqual([]);
      expect(s.canUndo).toBe(false);
      expect(() => run(s, { type: "admin/undo" })).toThrow("取り消せる操作がありません");
    }
  });

  it("存在しないゲームは指定できない。プレイヤーはリセットできない", () => {
    const s = playedSession();
    expect(() => run(s, { type: "reset/game", game: "game9" as "game1" })).toThrow("存在しません");
    for (const cmd of [{ type: "reset/game", game: "game1" }, { type: "reset/logs" }, { type: "reset/users" }, { type: "reset/all" }] as const) {
      expect(() => s.dispatch(player("a"), cmd)).toThrow("管理者のみ");
    }
    expect(s.state.users.a).toBeDefined();
  });
});
