import { describe, expect, it } from "vitest";
import type { Command } from "../../../shared/commands";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";
import { normalizeState } from "../state";
import { ADMIN, player, run, sessionWithUsers } from "../testing";
import { Session } from "../session";
import { canonicalPassword, findUserByPassword, generatePassword } from "./passwords";

describe("参加者の登録・表示名・パスワード", () => {
  it("IDを省略して登録すると内部のIDが自動で付き、パスワードが発行される", () => {
    const s = new Session();
    run(s, { type: "user/create", users: [{ name: "山田" }, { name: "佐藤" }] });
    expect(s.state.userOrder).toEqual(["p001", "p002"]);
    const pw = s.state.auth.credentials.p001!.password;
    expect(pw).toMatch(/^[a-z]+-[a-z]+-\d{4}$/);
    expect(s.state.auth.credentials.p001!.password).not.toBe(s.state.auth.credentials.p002!.password);
    // 操作ログにはパスワードを残さない
    expect(s.data.logs.some((l) => l.summary.includes(pw))).toBe(false);
  });

  it("表示名を変えてもメダル・記録は同じIDのまま", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "medal/trade", a: "a", b: "b", aGives: [{ owner: "a", count: 3 }], bGives: [] });
    run(s, { type: "user/rename", userId: "a", name: "新しい名前" });
    expect(s.state.users.a?.name).toBe("新しい名前");
    expect(s.state.medals.holdings.b?.a).toBe(3);
    expect(buildPlayerView(s.state, "b")!.medals.find((m) => m.ownerId === "a")?.ownerName).toBe("新しい名前");
    expect(() => run(s, { type: "user/rename", userId: "a", name: "名前b" })).toThrow("すでに使われています");
  });

  it("再発行するとパスワードと版が変わり、無効化では版だけが変わる", () => {
    const s = sessionWithUsers(["a"]);
    const before = { ...s.state.auth.credentials.a! };
    run(s, { type: "user/issuePassword", userId: "a" });
    expect(s.state.auth.credentials.a!.password).not.toBe(before.password);
    expect(s.state.auth.credentials.a!.version).toBe(before.version + 1);
    const pw = s.state.auth.credentials.a!.password;
    run(s, { type: "user/revokeSessions", userId: "a" });
    expect(s.state.auth.credentials.a).toEqual({ password: pw, version: before.version + 2 });
  });

  it("パスワードがない（以前に登録した）参加者にまとめて発行できる", () => {
    const s = sessionWithUsers(["a", "b"]);
    delete (s.state.auth.credentials as Record<string, unknown>).b;
    run(s, { type: "user/issueMissingPasswords" });
    expect(s.state.auth.credentials.b?.password).toBeTruthy();
    expect(() => run(s, { type: "user/issueMissingPasswords" })).toThrow("いません");
  });

  it("パスワードは管理画面にだけ送り、参加者・中継画面には送らない", () => {
    const s = sessionWithUsers(["a"]);
    const pw = s.state.auth.credentials.a!.password;
    expect(buildAdminView(s, new Set()).users[0]?.password).toBe(pw);
    expect(JSON.stringify(buildPlayerView(s.state, "a"))).not.toContain(pw);
    expect(JSON.stringify(buildScreenView(s.state))).not.toContain(pw);
  });

  it("参加者はパスワードの操作をできない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.dispatch(player("a"), { type: "user/issuePassword", userId: "a" })).toThrow("管理者のみ");
  });

  it("パスワードは大文字・全角・空白・記号の違いを区別せずに照合する", () => {
    const creds = { a: { password: "maple-river-42" }, b: { password: "tiger-snow-17" } };
    expect(findUserByPassword(creds, " Maple River 42 ")).toBe("a");
    expect(findUserByPassword(creds, "ＴＩＧＥＲ－ＳＮＯＷ－１７")).toBe("b");
    expect(findUserByPassword(creds, "maple-river-43")).toBeNull();
    expect(findUserByPassword(creds, "")).toBeNull();
  });

  it("作るパスワードは重複しない", () => {
    const used = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const pw = generatePassword(used);
      expect(used.has(canonicalPassword(pw))).toBe(false);
      used.add(canonicalPassword(pw));
    }
  });

  it("途中退室を設定・解除できる（敗退にはしない）", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "user/setLeft", userId: "a", left: true });
    expect(s.state.users.a).toMatchObject({ left: true, status: "active" });
    run(s, { type: "user/setLeft", userId: "a", left: false });
    expect(s.state.users.a?.left).toBe(false);
  });

  it("以前の保存データ（途中退室・パスワードの項目がない）も読み込める", () => {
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
