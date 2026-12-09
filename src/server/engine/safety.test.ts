// 運営の安全対策：操作者の記録・取り消し対象の確認・バックアップからの復元
import { describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { keyMatches, normalizeOperator } from "./actor";
import { player, run, sessionWithUsers } from "./testing";
import { buildAdminView } from "./views";

const SATO: Actor = { role: "admin", operator: "佐藤" };
const SUZUKI: Actor = { role: "admin", operator: "鈴木" };
const transfer = { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 2 } as const;

describe("操作者の記録", () => {
  it("管理者の操作ログに、操作者の名前が残る", () => {
    const s = sessionWithUsers(["a", "b"]);
    s.dispatch(SATO, transfer);
    expect(s.data.logs.at(-1)).toMatchObject({ operator: "佐藤", commandType: "medal/transfer" });
  });
  it("名前は前後の空白・制御文字を除き、20文字までにする。空なら記録しない", () => {
    expect(normalizeOperator("  佐藤\n ")).toBe("佐藤");
    expect(normalizeOperator("あ".repeat(30))).toHaveLength(20);
    expect(normalizeOperator("   ")).toBeUndefined();
    expect(normalizeOperator(null)).toBeUndefined();
  });
  it("管理画面には、接続中の操作者の名前を渡す", () => {
    const s = sessionWithUsers(["a"]);
    expect(buildAdminView(s, new Set(), ["佐藤", "鈴木"]).operators).toEqual(["佐藤", "鈴木"]);
  });
});

describe("取り消し対象の確認", () => {
  it("取り消す対象（直前の操作と操作者）を管理画面に出す", () => {
    const s = sessionWithUsers(["a", "b"]);
    s.dispatch(SATO, transfer);
    expect(buildAdminView(s, new Set()).undoTarget).toMatchObject({ commandType: "medal/transfer", operator: "佐藤" });
  });
  it("取り消した後は、その前の操作が対象になる。取り消しのログには誰の操作かを残す", () => {
    const s = sessionWithUsers(["a", "b"]);
    s.dispatch(SATO, transfer);
    s.dispatch(SUZUKI, { type: "flow/setScreen", screen: "game1" });
    const target = s.undoTarget!;
    expect(target.operator).toBe("鈴木");
    s.dispatch(SATO, { type: "admin/undo", expectSeq: target.seq });
    expect(s.data.logs.at(-1)?.summary).toContain("鈴木 の操作");
    expect(s.undoTarget).toMatchObject({ commandType: "medal/transfer", operator: "佐藤" });
  });
  it("確認した後に別の管理者が操作して対象が変わっていたら、取り消さない", () => {
    const s = sessionWithUsers(["a", "b"]);
    s.dispatch(SATO, transfer);
    const seen = s.undoTarget!.seq; // 佐藤さんが「取り消す」の確認を見ている間に
    s.dispatch(SUZUKI, { type: "flow/setScreen", screen: "game1" }); // 鈴木さんが操作した
    expect(() => s.dispatch(SATO, { type: "admin/undo", expectSeq: seen })).toThrow("取り消す対象が変わりました");
    expect(s.state.screen).toBe("game1"); // 鈴木さんの操作は消えない
    expect(s.state.medals.holdings.b?.a).toBe(2);
  });
  it("プレイヤーの操作の後は取り消せないので、対象もない", () => {
    const s = sessionWithUsers(["o", "a", "b"]);
    run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    s.dispatch(player("o"), { type: "game3/setQuestion", text: "q" });
    expect(s.undoTarget).toBeNull();
  });
});

describe("バックアップからの復元", () => {
  it("保存した状態に戻り、復元前の状態は「取り消す」で戻せる", () => {
    const s = sessionWithUsers(["a", "b"]);
    const backup = structuredClone(s.state);
    s.dispatch(SATO, transfer);
    s.restore(SUZUKI, backup, "テスト");
    expect(s.state.medals.holdings.b?.a ?? 0).toBe(0);
    expect(s.data.logs.at(-1)).toMatchObject({ commandType: "admin/restore", operator: "鈴木" });
    s.dispatch(SATO, { type: "admin/undo", expectSeq: s.undoTarget!.seq });
    expect(s.state.medals.holdings.b?.a).toBe(2);
  });
  it("形式が違うデータは受け付けず、状態も変わらない", () => {
    const s = sessionWithUsers(["a"]);
    const before = s.state;
    expect(() => s.restore(SATO, { foo: 1 }, "x")).toThrow("形式が正しくありません");
    expect(() => s.restore(SATO, null, "x")).toThrow("形式が正しくありません");
    expect(s.state).toBe(before);
  });
  it("管理者以外は復元できない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.restore(player("a"), structuredClone(s.state), "x")).toThrow("管理者のみ");
  });
});

describe("保存に失敗したときの巻き戻し", () => {
  it("投票の後に巻き戻すと、投票も「最後の操作が参加者か」も操作の前に戻る", () => {
    const s = sessionWithUsers(["o", "a", "b"]);
    run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    s.dispatch(player("o"), { type: "game3/setQuestion", text: "q" });
    run(s, { type: "game3/openVoting" });
    const snap = s.snapshot();
    const canUndoBefore = s.canUndo;
    s.dispatch(player("a"), { type: "game3/answer", answer: "yes" });
    s.rollback(snap);
    expect(s.state.game3.answers.a).toBeUndefined();
    expect(s.canUndo).toBe(canUndoBefore);
  });
  it("管理者の操作の後に巻き戻すと、状態・取り消し用の履歴・操作ログが操作の前に戻る", () => {
    const s = sessionWithUsers(["a", "b"]);
    const snap = s.snapshot();
    const [historyLen, logLen, seq] = [s.data.history.length, s.data.logs.length, s.data.seq];
    s.dispatch(SATO, transfer);
    s.rollback(snap);
    expect(s.state.medals.holdings.b?.a ?? 0).toBe(0);
    expect([s.data.history.length, s.data.logs.length, s.data.seq]).toEqual([historyLen, logLen, seq]);
    // 巻き戻した後も、普通に操作できる
    s.dispatch(SATO, transfer);
    expect(s.state.medals.holdings.b?.a).toBe(2);
  });
});

describe("バックアップの整合性", () => {
  it("投票・メダル・敗退の状態が、保存した時点のものにそろって戻る", () => {
    const s = sessionWithUsers(["o", "a", "b", "c"]);
    run(s, transfer, { type: "user/setStatus", userId: "c", status: "eliminated" });
    run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    s.dispatch(player("o"), { type: "game3/setQuestion", text: "q" });
    run(s, { type: "game3/openVoting" });
    s.dispatch(player("a"), { type: "game3/answer", answer: "no" });
    const backup = JSON.parse(JSON.stringify(s.state)); // ファイルに保存したのと同じ形
    // 保存した後にいろいろ変える
    s.dispatch(player("b"), { type: "game3/answer", answer: "yes" });
    run(s, { type: "user/setStatus", userId: "c", status: "active" }, { type: "medal/transfer", from: "b", to: "a", owner: "a", count: 2 });
    s.restore(SATO, backup, "テスト");
    expect(JSON.parse(JSON.stringify(s.state))).toEqual(backup);
    expect(s.state.game3.answers).toEqual({ a: "no" });
    expect(s.state.users.c?.status).toBe("eliminated");
    expect(s.state.medals.holdings.b?.a).toBe(2);
  });
  it("ユーザー一覧と表示順が食い違うファイルは復元しない", () => {
    const s = sessionWithUsers(["a", "b"]);
    const broken = structuredClone(s.state);
    broken.userOrder = ["a"];
    expect(() => s.restore(SATO, broken, "x")).toThrow("ユーザー一覧が壊れている");
  });
  it("存在しないユーザーのメダルを含むファイルは復元しない", () => {
    const s = sessionWithUsers(["a", "b"]);
    const broken = structuredClone(s.state);
    broken.medals.holdings.a = { ...broken.medals.holdings.a, ghost: 3 };
    expect(() => s.restore(SATO, broken, "x")).toThrow("メダルの記録が壊れている");
  });
});

describe("中継画面キー", () => {
  it("未設定（空）のときは、どんなキーでも通さない（中継画面は管理キーでだけ開ける）", () => {
    expect(keyMatches(undefined, "")).toBe(false);
    expect(keyMatches(undefined, "screen")).toBe(false);
    expect(keyMatches("", "")).toBe(false);
  });
  it("設定されていれば、同じ値のときだけ通す", () => {
    expect(keyMatches("screen", "screen")).toBe(true);
    expect(keyMatches("screen", "Screen")).toBe(false);
    expect(keyMatches("screen", null)).toBe(false);
  });
});
