import { describe, expect, it } from "vitest";
import type { Command } from "../../../shared/commands";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";
import { normalizeState } from "../state";
import { ADMIN, player, run, sessionWithUsers } from "../testing";
import { Session } from "../session";
import { canonicalPassword, findUserByPassword } from "./passwords";

describe("参加者の登録・表示名・ログインに使う ID", () => {
  it("表示名と、運営が決めた ID で登録する。内部の識別子は自動で付く。ID は操作ログに残さない", () => {
    const s = new Session();
    run(s, { type: "user/create", users: [{ name: "山田", loginId: "hgt-yamada-71" }, { name: "佐藤", loginId: "HGT-SATO-03" }] });
    expect(s.state.userOrder).toEqual(["p001", "p002"]);
    expect(s.state.auth.credentials.p001?.password).toBe("hgt-yamada-71");
    expect(s.data.logs.some((l) => l.summary.includes("yamada"))).toBe(false);
  });

  it("ID は大文字・小文字や記号の違いも含めて重複させない。短すぎる ID・空の ID は使えない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "user/create", users: [{ name: "x", loginId: "LOGIN_A" }] })).toThrow("ほかの参加者が使っています");
    expect(() => run(s, { type: "user/create", users: [{ name: "x", loginId: "abc1-x" }, { name: "y", loginId: "ABC1X" }] })).toThrow("ほかの参加者が使っています");
    expect(() => run(s, { type: "user/create", users: [{ name: "x", loginId: "a-1" }] })).toThrow("4文字以上");
    expect(() => run(s, { type: "user/create", users: [{ name: "x", loginId: "  " }] })).toThrow("ID を入力してください");
  });

  it("表示名を変えてもメダル・記録は同じ内部の識別子のまま", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 3 }], bGives: [] });
    run(s, { type: "user/rename", userId: "a", name: "新しい名前" });
    expect(s.state.users.a?.name).toBe("新しい名前");
    expect(s.state.medals.holdings.b?.a).toBe(3);
    expect(buildPlayerView(s.state, "b")!.medals.find((m) => m.ownerId === "a")?.ownerName).toBe("新しい名前");
    expect(() => run(s, { type: "user/rename", userId: "a", name: "名前b" })).toThrow("すでに使われています");
  });

  it("ID を変更すると版が上がる（それまでのログインは無効）。無効化では ID は変わらない", () => {
    const s = sessionWithUsers(["a"]);
    const v = s.state.auth.credentials.a!.version;
    run(s, { type: "user/setLoginId", userId: "a", loginId: "new-id-2025" });
    expect(s.state.auth.credentials.a).toEqual({ password: "new-id-2025", version: v + 1 });
    expect(() => run(s, { type: "user/setLoginId", userId: "a", loginId: "new-id-2025" })).toThrow("同じ ID");
    run(s, { type: "user/revokeSessions", userId: "a" });
    expect(s.state.auth.credentials.a).toEqual({ password: "new-id-2025", version: v + 2 });
    expect(s.data.logs.some((l) => l.summary.includes("new-id"))).toBe(false);
  });

  it("ID がない（以前に登録した）参加者に、あとから ID を設定できる", () => {
    const s = new Session();
    run(s, { type: "user/create", users: [{ id: "a", name: "A" }] });
    expect(s.state.auth.credentials.a).toBeUndefined();
    run(s, { type: "user/setLoginId", userId: "a", loginId: "room331-a" });
    expect(s.state.auth.credentials.a?.version).toBe(1);
  });

  it("ID は管理画面にだけ送り、参加者・中継画面には送らない", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/assign", userId: "a", room: 0 }, { type: "game1/assign", userId: "b", room: 0 });
    expect(buildAdminView(s, new Set()).users[0]?.loginId).toBe("login-a");
    for (const v of [buildPlayerView(s.state, "a"), buildPlayerView(s.state, "b"), buildScreenView(s.state)]) {
      expect(JSON.stringify(v)).not.toContain("login-");
    }
  });

  it("まとめて追加：新しい人は登録し、登録済みの表示名の人は ID を設定・変更する", () => {
    const s = new Session();
    run(s, { type: "user/create", users: [{ id: "a", name: "山田" }, { id: "b", name: "佐藤", loginId: "sato-old-1" }] });
    run(s, {
      type: "user/import",
      rows: [
        { name: "山田", loginId: "yamada-x1" },
        { name: "佐藤", loginId: "sato-new-2" },
        { name: "鈴木", loginId: "suzuki-z3" },
      ],
    });
    expect(s.state.auth.credentials.a?.password).toBe("yamada-x1");
    expect(s.state.auth.credentials.b).toMatchObject({ password: "sato-new-2", version: 2 });
    const suzuki = Object.values(s.state.users).find((u) => u.name === "鈴木")!;
    expect(s.state.auth.credentials[suzuki.id]?.password).toBe("suzuki-z3");
    expect(s.state.medals.holdings[suzuki.id]?.[suzuki.id]).toBe(100);
    expect(s.data.logs.at(-1)?.summary).toBe("まとめて追加：新しく 1 人を登録・2 人の ID を設定（変更なし 0 人）");
  });

  it("まとめて追加：1行でも問題があれば何も反映しない（行番号を示す）", () => {
    const s = sessionWithUsers(["a"]);
    const before = JSON.stringify(s.state);
    expect(() => run(s, { type: "user/import", rows: [{ name: "新人1", loginId: "new-one-1" }, { name: "新人2", loginId: "LOGIN-A" }] })).toThrow("2行目：その ID はほかの参加者");
    expect(() => run(s, { type: "user/import", rows: [{ name: "新人1", loginId: "same-id-1" }, { name: "新人2", loginId: "SAME_ID_1" }] })).toThrow("2行目");
    expect(() => run(s, { type: "user/import", rows: [{ name: "新人1", loginId: "abcd-1" }, { name: "新人1", loginId: "abcd-2" }] })).toThrow("一覧の中で重複");
    expect(() => run(s, { type: "user/import", rows: [{ name: "", loginId: "abcd-1" }] })).toThrow("1行目：表示名を入力してください");
    expect(JSON.stringify(s.state)).toBe(before);
    // 入れ替え（a と新しい人で ID を交換するような変更）も、一覧の中で重ならなければ通る
    run(s, { type: "user/import", rows: [{ name: "名前a", loginId: "swap-aaaa" }, { name: "新人", loginId: "login-a" }] });
    expect(s.state.auth.credentials.a?.password).toBe("swap-aaaa");
  });

  it("参加者は ID の操作をできない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.dispatch(player("a"), { type: "user/setLoginId", userId: "a", loginId: "hack-1234" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "user/import", rows: [{ name: "x", loginId: "hack-1234" }] })).toThrow("管理者のみ");
  });

  it("ID は大文字・全角・空白・記号の違いを区別せずに照合する", () => {
    const creds = { a: { password: "HGT-0331" }, b: { password: "tiger-snow-17" } };
    expect(findUserByPassword(creds, " hgt 0331 ")).toBe("a");
    expect(findUserByPassword(creds, "ＴＩＧＥＲ－ＳＮＯＷ－１７")).toBe("b");
    expect(findUserByPassword(creds, "hgt-0332")).toBeNull();
    expect(findUserByPassword(creds, "")).toBeNull();
    expect(canonicalPassword("A-b_c 1")).toBe("abc1");
  });

  it("途中退室を設定・解除できる（敗退にはしない）", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "user/setLeft", userId: "a", left: true });
    expect(s.state.users.a).toMatchObject({ left: true, status: "active" });
    run(s, { type: "user/setLeft", userId: "a", left: false });
    expect(s.state.users.a?.left).toBe(false);
  });

  it("以前の保存データ（途中退室・ID の項目がない）も読み込める", () => {
    const old = JSON.parse(JSON.stringify(sessionWithUsers(["a"]).state));
    delete old.auth;
    delete old.users.a.left;
    delete old.medals.trades;
    const st = normalizeState(old);
    expect(st.users.a?.left).toBe(false);
    expect(st.auth.credentials).toEqual({});
    expect(st.medals.trades).toEqual([]);
  });
});

describe("メダルの取引（紙のチケット）", () => {
  it("複数名義をまとめた交換を1回で反映し、記録を残す", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "medal/trade", a: "c", b: "a", aGives: [{ owner: "c", count: 5 }], bGives: [] });
    run(s, {
      type: "medal/trade",
      a: "a",
      b: "b",
      aGives: [
        { owner: "a", count: 2 },
        { owner: "c", count: 5 },
      ],
      bGives: [{ owner: "b", count: 4 }],
      note: "チケット12",
    });
    expect(s.state.medals.holdings.a).toEqual({ a: 8, b: 4 });
    expect(s.state.medals.holdings.b).toEqual({ a: 2, b: 6, c: 5 });
    expect(s.state.medals.trades.at(-1)).toMatchObject({ id: 2, kind: "trade", note: "チケット12", revertedBy: null });
  });

  it("1つでも足りなければ何も反映しない", () => {
    const s = sessionWithUsers(["a", "b"]);
    const before = structuredClone(s.state.medals.holdings);
    expect(() =>
      run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 3 }], bGives: [{ owner: "b", count: 11 }] }),
    ).toThrow("10 枚しか持っていません");
    expect(s.state.medals.holdings).toEqual(before);
    expect(s.state.medals.trades).toEqual([]);
  });

  it("同じ名義を2行に分けても合計で確認する", () => {
    const s = sessionWithUsers(["a", "b"]);
    expect(() =>
      run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 6 }, { owner: "a", count: 6 }], bGives: [] }),
    ).toThrow("12 枚が必要");
  });

  it("無効なメダル（敗退者名義）も取引できる", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "user/setStatus", userId: "a", status: "eliminated" });
    run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 10 }], bGives: [] });
    expect(s.state.medals.holdings.b).toEqual({ a: 10, b: 10 });
  });

  it("密輸ゲームの進行中は受け付けない。例外として反映すると記録に印が付く", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "game2/setTotalTurns", count: 12 }, { type: "game2/setPhase", phase: "playing" });
    const trade: Command = { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 1 }], bGives: [] };
    expect(() => run(s, trade)).toThrow("密輸ゲームの進行中");
    expect(() => run(s, { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 1 })).toThrow("密輸ゲームの進行中");
    expect(() => run(s, { type: "medal/consume", holder: "a", items: [{ owner: "a", count: 1 }] })).toThrow("密輸ゲームの進行中");
    run(s, { ...trade, exception: true } as Command);
    expect(s.state.medals.trades.at(-1)?.exception).toBe(true);
    expect(s.data.logs.at(-1)?.summary).toContain("【例外】");
    // 直接編集（修正用）は止めない
    run(s, { type: "medal/set", holder: "a", owner: "a", count: 5 });
  });

  it("メダルを消費すると保有から消え、得点の対象外になる。取り消すと戻る", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/consume", holder: "a", items: [{ owner: "a", count: 4 }], note: "公式アイテム" });
    expect(s.state.medals.holdings.a).toEqual({ a: 6 });
    expect(buildPlayerView(s.state, "a")!.medalSummary.validCount).toBe(6);
    run(s, { type: "medal/revertTrade", id: 1 });
    expect(s.state.medals.holdings.a).toEqual({ a: 10 });
    expect(s.state.medals.trades.map((t) => [t.id, t.revertedBy, t.revertOf])).toEqual([
      [1, 2, null],
      [2, null, 1],
    ]);
    expect(() => run(s, { type: "medal/revertTrade", id: 1 })).toThrow("すでに取り消しています");
  });

  it("取引の取り消しは、今の保有枚数が足りなければできない", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 5 }], bGives: [] });
    run(s, { type: "medal/trade", a: "b", b: "c", aGives: [{ owner: "a", count: 5 }], bGives: [] });
    expect(() => run(s, { type: "medal/revertTrade", id: 1 })).toThrow("0 枚しか持っていません");
  });

  it("参加者は取引を操作できない", () => {
    const s = sessionWithUsers(["a", "b"]);
    expect(() => s.dispatch(player("a"), { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 1 }], bGives: [] })).toThrow("管理者のみ");
    expect(ADMIN.role).toBe("admin");
  });
});
