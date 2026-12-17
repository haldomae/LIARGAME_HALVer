import { describe, expect, it } from "vitest";
import { GameError } from "../errors";
import { medalCounts, medalEntries } from "./medals";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

describe("ユーザー", () => {
  it("作成すると自分のメダルを初期枚数ぶん持つ", () => {
    const s = sessionWithUsers(["a", "b"], 60);
    expect(s.state.medals.holdings.a).toEqual({ a: 60 });
    expect(s.state.users.b?.status).toBe("active");
  });

  it("IDの重複は作成できない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "user/create", users: [{ id: "a", name: "x" }] })).toThrow(GameError);
  });

  it("削除すると、他の人が持っているそのユーザーのメダルも消える", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 3 }, { type: "user/delete", userId: "a" });
    expect(s.state.medals.holdings.b).toEqual({ b: 10 });
    expect(s.state.userOrder).toEqual(["b"]);
  });

  it("プレイヤーは管理者用の操作ができない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.dispatch(player("a"), { type: "user/delete", userId: "a" })).toThrow("管理者のみ");
  });
});

describe("メダル", () => {
  it("保有メダルの合計（medalCounts）は、保有メダルの一覧（medalEntries）から数えた値と同じ", () => {
    const s = sessionWithUsers(["a", "b", "c", "d"], 10);
    run(
      s,
      { type: "medal/transfer", from: "b", to: "a", owner: "b", count: 4 },
      { type: "medal/transfer", from: "c", to: "a", owner: "c", count: 3 },
      { type: "medal/set", holder: "a", owner: "d", count: 0 },
      { type: "user/setStatus", userId: "c", status: "eliminated" },
    );
    for (const id of ["a", "b", "c", "d"]) {
      const entries = medalEntries(s.state, id);
      const sum = (valid: boolean) => entries.filter((m) => m.valid === valid).reduce((n, m) => n + m.count, 0);
      expect(medalCounts(s.state, id)).toEqual({ valid: sum(true), invalid: sum(false) });
    }
    expect(medalCounts(s.state, "a")).toEqual({ valid: 14, invalid: 3 });
    const row = buildAdminView(s, new Set()).users.find((u) => u.id === "a");
    expect([row?.validMedalCount, row?.invalidMedalCount]).toEqual([14, 3]);
    expect(buildPlayerView(s.state, "a")?.medalSummary).toMatchObject({ validCount: 14, invalidCount: 3 });
  });
  it("マス目の直接編集（medal/set）：どの人・どの名義でも枚数を書き換えられ、管理画面の保有に反映される。0 で消える", () => {
    const s = sessionWithUsers(["a", "b", "c"], 10);
    run(s, { type: "medal/set", holder: "a", owner: "c", count: 7 }, { type: "medal/set", holder: "b", owner: "b", count: 0 });
    const holdings = buildAdminView(s, new Set()).medals.holdings;
    expect(holdings.a).toEqual({ a: 10, c: 7 });
    expect(holdings.b).toEqual({});
    expect(() => run(s, { type: "medal/set", holder: "a", owner: "c", count: -1 })).toThrow("0以上の整数");
    expect(() => run(s, { type: "medal/set", holder: "a", owner: "c", count: 1.5 })).toThrow("0以上の整数");
    expect(() => run(s, { type: "medal/set", holder: "a", owner: "zz", count: 1 })).toThrow();
    expect(() => s.dispatch(player("a"), { type: "medal/set", holder: "a", owner: "b", count: 99 })).toThrow("管理者のみ");
  });
  it("移動できる。持っている以上は移動できない", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 4 });
    expect(s.state.medals.holdings.a).toEqual({ a: 6 });
    expect(s.state.medals.holdings.b).toEqual({ b: 10, a: 4 });
    expect(() => run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 7 })).toThrow(GameError);
  });

  it("交換は両方の移動がまとめて行われ、片方が失敗したら何も変わらない", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/exchange", a: "a", b: "b", aGives: { owner: "a", count: 2 }, bGives: { owner: "b", count: 5 } });
    expect(s.state.medals.holdings.a).toEqual({ a: 8, b: 5 });
    const before = structuredClone(s.state);
    expect(() =>
      run(s, { type: "medal/exchange", a: "a", b: "b", aGives: { owner: "a", count: 1 }, bGives: { owner: "b", count: 99 } }),
    ).toThrow(GameError);
    expect(s.state).toEqual(before);
  });

  it("持ち主が敗退すると、誰が持っていても無効になる。復活すれば戻る", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 3 }, { type: "user/setStatus", userId: "a", status: "eliminated" });
    const medals = buildPlayerView(s.state, "b")!.medals;
    expect(medals.find((m) => m.ownerId === "a")).toMatchObject({ count: 3, valid: false });
    expect(medals.find((m) => m.ownerId === "b")).toMatchObject({ count: 10, valid: true });
    run(s, { type: "user/setStatus", userId: "a", status: "active" });
    expect(buildPlayerView(s.state, "b")!.medals.every((m) => m.valid)).toBe(true);
  });

  it("投影用のランキングは、公開した時点の有効なメダルの枚数だけを出す（その後の移動は次の公開まで出ない）", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    expect(buildScreenView(s.state).medalRanking).toBeNull();
    run(s, { type: "medal/transfer", from: "a", to: "c", owner: "a", count: 10 }, { type: "user/setStatus", userId: "a", status: "eliminated" });
    run(s, { type: "medal/publishRanking" });
    const ranking = buildScreenView(s.state).medalRanking!;
    // a のメダルは無効なので、c は自分のメダル10枚だけ。a は0点なので載らない
    expect(ranking.entries.map((r) => [r.userId, r.rank, r.validCount])).toEqual([
      ["b", 1, 10],
      ["c", 1, 10],
    ]);
    run(s, { type: "medal/transfer", from: "b", to: "c", owner: "b", count: 5 });
    expect(buildScreenView(s.state).medalRanking!.entries.find((r) => r.userId === "c")?.validCount).toBe(10);
    // ゲーム中の画面では送らない（待機画面だけに出すので、通信量を減らす）
    run(s, { type: "flow/setScreen", screen: "game1" });
    expect(buildScreenView(s.state).medalRanking).toBeNull();
    run(s, { type: "flow/setScreen", screen: "waiting" }, { type: "medal/unpublishRanking" });
    expect(buildScreenView(s.state).medalRanking).toBeNull();
  });
});

describe("進行と取り消し", () => {
  it("画面を切り替えると全員の画面データが変わる", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "flow/setScreen", screen: "game2" });
    expect(buildPlayerView(s.state, "a")!.game.screen).toBe("game2");
    expect(buildScreenView(s.state).screen).toBe("game2");
  });

  it("直前の管理者の操作を取り消せる", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 4 }, { type: "admin/undo" });
    expect(s.state.medals.holdings.a).toEqual({ a: 10 });
    expect(s.data.logs.at(-1)?.summary).toContain("取り消し");
  });

  it("管理者の操作の後にプレイヤーが操作していたら取り消せない", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "flow/setScreen", screen: "game1" });
    // 失敗したプレイヤー操作は数えない
    expect(() => s.dispatch(player("a"), { type: "game1/setPhase", phase: "voting" })).toThrow(GameError);
    expect(s.canUndo).toBe(true);
    // TODO: game1/vote ができたら、実際の投票で置き換える
    s.data.playerActedSinceAdmin = true;
    expect(s.canUndo).toBe(false);
    expect(() => run(s, { type: "admin/undo" })).toThrow("プレイヤーの操作があった");
  });

  it("管理画面には操作ログとオンライン状態が入る", () => {
    const s = sessionWithUsers(["a", "b"]);
    const view = buildAdminView(s, new Set(["a"]));
    expect(view.users.map((u) => u.online)).toEqual([true, false]);
    expect(view.logs[0]?.summary).toContain("登録");
    expect(view.canUndo).toBe(true);
  });
});

describe("名前の重複とメダルの並び順", () => {
  it("表示名が他の参加者と重複する参加者・表示名が空の参加者は登録できない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "user/create", users: [{ id: "x", name: "名前a" }] })).toThrow("表示名「名前a」はすでに使われています");
    expect(() => run(s, { type: "user/create", users: [{ id: "x", name: "山田" }, { id: "y", name: "山田" }] })).toThrow("表示名「山田」");
    expect(() => run(s, { type: "user/create", users: [{ id: "x", name: " " }] })).toThrow("表示名を入力してください");
    expect(s.state.userOrder).toEqual(["a"]);
  });

  it("保有メダルは、有効なものが先・枚数の多い順に並ぶ", () => {
    const s = sessionWithUsers(["a", "b", "c", "d"]);
    run(
      s,
      { type: "medal/set", holder: "a", owner: "b", count: 3 },
      { type: "medal/set", holder: "a", owner: "c", count: 30 },
      { type: "medal/set", holder: "a", owner: "d", count: 50 },
      { type: "user/setStatus", userId: "d", status: "eliminated" },
    );
    expect(buildPlayerView(s.state, "a")!.medals.map((m) => [m.ownerId, m.count])).toEqual([
      ["c", 30],
      ["a", 10],
      ["b", 3],
      ["d", 50],
    ]);
  });
});
