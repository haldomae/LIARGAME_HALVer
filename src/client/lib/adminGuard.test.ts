import { describe, expect, it } from "vitest";
import { DUPLICATE_WINDOW } from "../../shared/commands";
import { DuplicateGuard } from "./adminGuard";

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
