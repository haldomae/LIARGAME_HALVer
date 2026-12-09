import { describe, expect, it } from "vitest";
import { DUPLICATE_WINDOW } from "../../shared/commands";
import type { AdminView } from "../../shared/views";
import { DuplicateGuard, confirmMessage } from "./adminGuard";

describe("影響の大きい操作の確認", () => {
  // 確認文に使う項目だけを持つ管理画面のデータ
  const view = {
    screen: "waiting",
    users: [
      { id: "a", name: "名前a" },
      { id: "b", name: "名前b" },
    ],
    game1: { turn: 0 },
    game2: { groups: [] },
    game3: { turn: 0 },
  } as unknown as AdminView;
  it("メダルの移動は、誰から誰へ何枚かを文章にする", () => {
    expect(confirmMessage({ type: "medal/transfer", from: "a", to: "b", owner: "a", count: 2 }, view)).toBe(
      "名前a が持っている「名前a のメダル」2 枚を、名前b に移動します。",
    );
  });
  it("相手を選んでいないときは確認しない（サーバーが理由を返す）", () => {
    expect(confirmMessage({ type: "medal/transfer", from: "", to: "b", owner: "a", count: 1 }, view)).toBeNull();
  });
  it("画面の切り替えは、今と同じ画面なら確認しない", () => {
    expect(confirmMessage({ type: "flow/setScreen", screen: "waiting" }, view)).toBeNull();
    expect(confirmMessage({ type: "flow/setScreen", screen: "game1" }, view)).toContain("英雄ゲーム");
  });
  it("ボタン側で確認している操作や、軽い操作では確認しない", () => {
    expect(confirmMessage({ type: "game1/adjustVotes", userId: "a", delta: 1 }, view)).toBeNull();
    expect(confirmMessage({ type: "game3/reveal" }, view)).toBeNull();
  });
});

describe("二重処理の防止", () => {
  it("同じ操作を2秒以内にもう一度送ろうとしたら止める", () => {
    const g = new DuplicateGuard();
    const cmd = { type: "medal/transfer", from: "a", to: "b", owner: "a", count: 2 } as const;
    expect(g.allow(cmd, 1000)).toBe(true);
    expect(g.allow(cmd, 1500)).toBe(false);
    expect(g.allow(cmd, 1000 + DUPLICATE_WINDOW + 1)).toBe(true);
  });
  it("内容が違えば止めない。＋1 のように繰り返す操作も止めない", () => {
    const g = new DuplicateGuard();
    expect(g.allow({ type: "medal/transfer", from: "a", to: "b", owner: "a", count: 2 }, 0)).toBe(true);
    expect(g.allow({ type: "medal/transfer", from: "a", to: "b", owner: "a", count: 3 }, 1)).toBe(true);
    expect(g.allow({ type: "game1/adjustVotes", userId: "a", delta: 1 }, 2)).toBe(true);
    expect(g.allow({ type: "game1/adjustVotes", userId: "a", delta: 1 }, 3)).toBe(true);
  });
});
