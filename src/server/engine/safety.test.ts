// 運営の安全対策：操作者の記録・取り消し対象の確認・バックアップからの復元
import { describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { normalizeOperator } from "./actor";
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
