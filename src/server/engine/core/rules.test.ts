import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../../../shared/rules";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

describe("ルール", () => {
  it("書き換えると、今の画面のルールとしてプレイヤーと投影用画面に届く", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "rules/set", screen: "game3", title: " 少数決（改） ", body: " 新しいルール " }, { type: "flow/setScreen", screen: "game3" });
    expect(buildPlayerView(s.state, "a")!.rule).toEqual({ title: "少数決（改）", body: "新しいルール" });
    expect(buildScreenView(s.state).rule.title).toBe("少数決（改）");
    expect(buildAdminView(s, new Set()).rules.game3.edited).toBe(true);
    expect(buildAdminView(s, new Set()).rules.game1.edited).toBe(false);
  });

  it("初期値に戻せる", () => {
    const s = sessionWithUsers(["a"]);
    run(s, { type: "rules/set", screen: "waiting", title: "x", body: "y" }, { type: "rules/reset", screen: "waiting" });
    expect(s.state.rules.waiting).toEqual(DEFAULT_RULES.waiting);
  });

  it("空の見出し・本文や、存在しない画面は受け付けない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "rules/set", screen: "game1", title: " ", body: "y" })).toThrow("見出しを入力");
    expect(() => run(s, { type: "rules/set", screen: "game1", title: "x", body: "" })).toThrow("本文を入力");
    expect(() => run(s, { type: "rules/set", screen: "nope" as "game1", title: "x", body: "y" })).toThrow("存在しません");
  });

  it("プレイヤーはルールを書き換えられない", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => s.dispatch(player("a"), { type: "rules/set", screen: "game1", title: "x", body: "y" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "rules/reset", screen: "game1" })).toThrow("管理者のみ");
  });
});
