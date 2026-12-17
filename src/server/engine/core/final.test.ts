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

describe("最終結果（総合ランキング・2026-12-17）", () => {
  const close = (s: Session) => run(s, { type: "medal/setTradingClosed", closed: true });

  it("有効メダルを1枚以上持っている人全員を、有効メダル × 100ポイントの多い順に並べる。同点は同順位", () => {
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

  it("敗退者も対象。有効メダル0枚の人は載せない", () => {
    const s = endgame();
    run(s, { type: "user/setStatus", userId: "a", status: "eliminated" });
    // a が敗退すると a 名義のメダルは無効になるが、a が持っている他人名義のメダルは有効
    expect(admin(s).preview[0]).toMatchObject({ id: "b", active: true });
    expect(admin(s).preview.find((r) => r.id === "a")).toMatchObject({ validCount: 6, score: 600, active: false });
    expect(admin(s).preview.some((r) => r.id === "g")).toBe(false);
  });

  it("メダル取引を締め切るまで最終集計できない。集計後は取引を受け付けず、取引の再開もできない", () => {
    const s = endgame();
    expect(() => run(s, { type: "final/freeze" })).toThrow("先にメダル取引を締め切って");
    close(s);
    expect(() => run(s, { type: "medal/trade", a: "a", b: "c", aGives: [{ owner: "a", count: 1 }], bGives: [] })).toThrow("締切後は");
    run(s, { type: "final/freeze" });
    expect(() => run(s, { type: "medal/trade", a: "a", b: "c", aGives: [{ owner: "a", count: 1 }], bGives: [] })).toThrow("最終ランキングを確定した後は");
    expect(() => run(s, { type: "medal/setTradingClosed", closed: false })).toThrow("最終集計の後は取引を再開できません");
    // 例外の修正は反映できるが、固定した順位は変わらない（再集計は、集計を取り消してからやり直す）
    run(s, { type: "medal/trade", a: "c", b: "e", aGives: [{ owner: "c", count: 10 }], bGives: [], exception: true });
    expect(admin(s).frozen!.find((r) => r.id === "e")?.score).toBe(700);
    run(s, { type: "final/unfreeze" }, { type: "final/freeze" });
    expect(admin(s).frozen!.find((r) => r.id === "e")?.score).toBe(1700);
  });

  it("公開するまで、参加者・中継画面に順位を送らない。公開すると全員分と総合1位（CHAMPION）を送る", () => {
    const s = endgame();
    close(s);
    run(s, { type: "final/freeze" });
    for (const v of [screenFinal(s), playerFinal(s, "a")]) {
      expect(v).toMatchObject({ frozen: true, published: false, standings: [], champions: [] });
      expect(JSON.stringify(v)).not.toContain("名前a");
    }
    run(s, { type: "final/publish" });
    expect(screenFinal(s).standings).toHaveLength(6);
    expect(screenFinal(s).champions.map((r) => r.id)).toEqual(["a"]);
    expect(playerFinal(s, "c").myStanding?.rank).toBe(3);
    expect(playerFinal(s, "g").myStanding).toBeNull();
    run(s, { type: "final/unpublish" });
    expect(screenFinal(s).standings).toEqual([]);
  });

  it("1位が同点なら同率1位として全員を出す（抽選はしない）", () => {
    const s = sessionWithUsers(["a", "b", "c"], 10);
    run(s, { type: "flow/setScreen", screen: "final" }, { type: "medal/setTradingClosed", closed: true }, { type: "final/freeze" }, { type: "final/publish" });
    expect(screenFinal(s).champions.map((r) => [r.id, r.rank])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 1],
    ]);
  });

  it("少数決の最終勝者は総合優勝と別に出す", () => {
    const s = endgame();
    run(s, { type: "game3/settle", survivors: ["e"] });
    expect(screenFinal(s).lastSurvivors).toEqual(["名前e"]);
  });

  it("集計に入っている人は削除できない。操作は管理者のみ", () => {
    const s = endgame();
    close(s);
    run(s, { type: "final/freeze" });
    expect(() => run(s, { type: "user/delete", userId: "e" })).toThrow("最終集計の順位表");
    expect(() => s.dispatch(player("a"), { type: "final/publish" })).toThrow("管理者のみ");
  });

  it("今の形の保存データは、読み込み直しても集計・公開の状態をそのまま残す", () => {
    const s = endgame();
    run(s, { type: "medal/setTradingClosed", closed: true }, { type: "final/freeze" }, { type: "final/publish" });
    const state = normalizeState(JSON.parse(JSON.stringify(s.state)));
    expect(state.final.published).toBe(true);
    expect(state.final.frozen).toHaveLength(6);
    expect(state.medals.tradingClosed).toBe(true);
  });

  it("以前の形（TOP5方式）の保存データは、集計を取り消した状態で読み込む", () => {
    const saved = JSON.parse(JSON.stringify(endgame().state));
    saved.final = { includeEliminated: true, frozen: [], frozenAt: 1, tieBreak: null, revealed: 2 };
    const state = normalizeState(saved);
    expect(state.final).toEqual({ frozen: null, frozenAt: null, published: false });
  });
});
