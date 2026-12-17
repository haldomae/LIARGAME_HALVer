import { describe, expect, it } from "vitest";
import { sessionWithUsers } from "./testing";
import { DEFAULT_RULES, PREVIOUS_DEFAULT_RULES } from "../../shared/rules";
import { createInitialState, normalizeState } from "./state";
import { Session, createSessionData } from "./session";
import { buildAdminView, buildPlayerView, buildScreenView } from "./views";
import { run } from "./testing";

/** 古いバージョンで保存された形（後から増えた項目がない）を作る */
function oldShapeState(): unknown {
  const s = createInitialState() as unknown as Record<string, Record<string, unknown>>;
  delete s.game1!.winnersPerRoom;
  delete s.game1!.requireAllBallots;
  delete s.game2!.lastSmuggle;
  s.game3 = { phase: "setup", turn: 0 };
  s.users = { u1: { id: "u1", name: "一郎", status: "active", eliminatedIn: null } };
  (s as Record<string, unknown>).userOrder = ["u1"];
  return s;
}

describe("保存データの互換", () => {
  it("ターン数の変更：少数決のターン数は消し、密輸ゲームは対戦を記録済みなら通常戦の対戦数の半分を引き継ぐ", () => {
    const saved = createInitialState() as unknown as Record<string, Record<string, unknown>>;
    saved.game3 = { ...saved.game3, totalTurns: 3 };
    saved.game2 = { ...saved.game2, settings: { ...(saved.game2!.settings as object), regularBattles: 24 } };
    delete saved.game2!.totalTurns;
    const before = normalizeState(structuredClone(saved));
    expect(before.game3).not.toHaveProperty("totalTurns");
    expect(before.game2.settings).not.toHaveProperty("regularBattles");
    expect(before.game2.totalTurns).toBe(0);
    saved.game2!.battles = [{ no: 1, attacker: 0, result: "empty", amount: 0, penalty: 0, extra: false }];
    expect(normalizeState(saved).game2.totalTurns).toBe(12);
  });

  it("古い形の保存データのままだと、管理画面のデータを作れない（不具合の再現）", () => {
    const data = createSessionData();
    data.state = oldShapeState() as typeof data.state;
    expect(() => buildAdminView(new Session(data), new Set())).toThrow(TypeError);
  });

  it("読み込み時に足りない項目を初期値で補うと、全画面のデータを作れて、元のデータは残る", () => {
    const state = normalizeState(oldShapeState());
    expect(state.game1.winnersPerRoom).toBe(16);
    expect(state.game2.lastSmuggle).toBeNull();
    expect(state.game3).toMatchObject({ ownerId: null, answers: {}, results: [] });
    expect(state.users.u1?.name).toBe("一郎");
    expect(state.rules.game1).toEqual(DEFAULT_RULES.game1);

    const data = createSessionData();
    data.state = state;
    const s = new Session(data);
    expect(() => buildAdminView(s, new Set())).not.toThrow();
    expect(buildPlayerView(s.state, "u1")).not.toBeNull();
    for (const screen of ["game1", "game2", "game3"] as const) {
      run(s, { type: "flow/setScreen", screen });
      expect(() => buildScreenView(s.state)).not.toThrow();
      expect(() => buildPlayerView(s.state, "u1")).not.toThrow();
    }
  });

  it("今の形の保存データは変わらない", () => {
    const state = createInitialState();
    expect(normalizeState(structuredClone(state))).toEqual(state);
  });

  it("以前の初期値のままのルールは今の初期値に置き換え、書き換えたルールは残す", () => {
    const saved = createInitialState();
    saved.rules.game1 = { ...PREVIOUS_DEFAULT_RULES.game1![0]! };
    saved.rules.game2 = { title: "密輸ゲーム", body: "運営が書き換えた文章" };
    const state = normalizeState(saved);
    expect(state.rules.game1).toEqual(DEFAULT_RULES.game1);
    expect(state.rules.game2).toEqual({ title: "密輸ゲーム", body: "運営が書き換えた文章" });
  });

  it("古い保存データの「使い切り（自動で配る）」は読み捨て、使わなかった票は消滅になる", () => {
    const old = oldShapeState() as unknown as { game1: Record<string, unknown> };
    old.game1 = { ...old.game1, requireAllBallots: true, autoVotes: { a: 3 } };
    const g = normalizeState(old).game1 as unknown as Record<string, unknown>;
    expect(g.unusedMode).toBe("expire");
    expect("requireAllBallots" in g || "autoVotes" in g).toBe(false);
  });

  it("今の形で保存したデータは、読み込み直しても何も変わらない（再起動しても状態が消えない）", () => {
    const s = sessionWithUsers(["a", "b", "c", "d"]);
    run(
      s,
      { type: "user/setLeft", userId: "d", left: true },
      { type: "game1/autoAssign" },
      { type: "game1/setUnusedMode", mode: "carry" },
      { type: "game1/startTurn" },
      { type: "game1/close" },
      { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 2 }], bGives: [], note: "x" },
      { type: "game2/setTeamSize", count: 2 },
      { type: "game3/setMaxRevotes", count: 3 },
      { type: "display/setMoney", format: { unit: "G", style: "comma" } },
      { type: "medal/setTradingClosed", closed: true },
      { type: "final/freeze" },
      { type: "final/publish" },
    );
    const saved = JSON.parse(JSON.stringify(s.state));
    expect(normalizeState(saved)).toEqual(saved);
  });
});
