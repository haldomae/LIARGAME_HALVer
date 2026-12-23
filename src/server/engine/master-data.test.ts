// マスターデータの抜き出し（scripts/master-data.mjs）と、そのファイルからの復旧
// @ts-expect-error Worker 用の型設定には Node の型を入れていない（テストだけで使う）
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error 型定義のないスクリプト
import { extractMaster } from "../../../scripts/master-data.mjs";
import { Session, createSessionData } from "./session";
import { run, sessionWithUsers } from "./testing";

/** 参加者・記録があり、設定も初期値から変えた状態のバックアップ */
function usedBackup() {
  const s = sessionWithUsers(["himitsu-a", "himitsu-b"], 10);
  run(s, { type: "medal/transfer", from: "himitsu-a", to: "himitsu-b", owner: "himitsu-a", count: 3 });
  const state = structuredClone(s.state);
  state.medals.initialCount = 77;
  state.rules.game1 = { title: "変更した題名", body: "変更した本文" };
  state.scoring.pointsPerMedal = 250;
  state.scoring.locked = true;
  state.display.money = { unit: "円", style: "comma" };
  Object.assign(state.game1, { totalTurns: 5, winnersPerRoom: 9, roomNames: ["甲", "乙", "丙"], phase: "voting", turn: 2, rooms: { "himitsu-a": 0 } });
  state.game2.totalTurns = 8;
  state.game2.settings.maxSmuggle = 123;
  state.game3.maxRevotes = 2;
  state.game3.question = "himitsu の質問";
  return { format: "hgt-backup", version: 1, exportedAt: "2026-12-20T00:00:00.000Z", state, logs: s.data.logs };
}

describe("マスターデータ", () => {
  it("参加者・メダル・ゲームの記録・操作ログを含まない", () => {
    const master = extractMaster(usedBackup());
    expect(JSON.stringify(master)).not.toContain("himitsu");
    expect(master.logs).toEqual([]);
    expect(master.state.users).toEqual({});
    expect(master.state).not.toHaveProperty("auth");
    expect(master.state).not.toHaveProperty("final");
  });

  it("空の環境に復元すると設定が戻り、ゲームは準備中から始まる", () => {
    const s = new Session(createSessionData());
    s.restore({ role: "admin" }, extractMaster(usedBackup()).state, "テスト");
    const r = s.state;
    expect(r.medals).toMatchObject({ initialCount: 77, holdings: {}, trades: [] });
    expect(r.rules.game1).toEqual({ title: "変更した題名", body: "変更した本文" });
    expect(r.scoring).toMatchObject({ pointsPerMedal: 250, locked: false });
    expect(r.display.money).toEqual({ unit: "円", style: "comma" });
    expect(r.game1).toMatchObject({ phase: "setup", turn: 0, rooms: {}, totalTurns: 5, winnersPerRoom: 9, roomNames: ["甲", "乙", "丙"] });
    expect(r.game2).toMatchObject({ phase: "setup", battles: [], totalTurns: 8, settings: { maxSmuggle: 123 } });
    expect(r.game3).toMatchObject({ phase: "setup", question: "", maxRevotes: 2 });
  });

  it("別の形式のファイルは受け付けない", () => {
    expect(() => extractMaster({ format: "other", state: {} })).toThrow("バックアップファイルではありません");
  });

  const saved = "restore/master-data.json";
  it.runIf(existsSync(saved))("リポジトリに残したマスターデータは、設定だけを含み、復元できる", () => {
    const file = JSON.parse(readFileSync(saved, "utf8"));
    expect(extractMaster(file)).toEqual(file);
    const s = new Session(createSessionData());
    s.restore({ role: "admin" }, file.state, "テスト");
    expect(s.state.userOrder).toEqual([]);
    expect(s.state.rules).toEqual(file.state.rules);
  });
});
