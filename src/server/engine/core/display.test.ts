import { describe, expect, it } from "vitest";
import { DEFAULT_MONEY_FORMAT, formatYen } from "../../../shared/money";
import { player, run, sessionWithUsers } from "../testing";
import { normalizeState } from "../state";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

describe("金額の表示形式", () => {
  it("初期値は単位なし・億と万で区切る（円は任意）。表示だけが変わり、金額の値は変わらない", () => {
    expect(formatYen(850_000_000, DEFAULT_MONEY_FORMAT)).toBe("8億5,000万");
    expect(formatYen(850_000_000, { unit: "円", style: "oku" })).toBe("8億5,000万円");
    expect(formatYen(850_000_000, { unit: "G", style: "oku" })).toBe("8億5,000万G");
    expect(formatYen(850_000_000, { unit: "", style: "comma" })).toBe("850,000,000");
    expect(formatYen(0, { unit: "", style: "oku" })).toBe("0");
  });

  it("管理画面で変えると、参加者・中継画面・管理画面の画面データに届く", () => {
    const s = sessionWithUsers(["a"]);
    const cash = s.state.game2.amounts[0]!.cash;
    run(s, { type: "display/setMoney", format: { unit: " ドル ", style: "comma" } });
    const f = { unit: "ドル", style: "comma" };
    expect(buildPlayerView(s.state, "a")!.money).toEqual(f);
    expect(buildScreenView(s.state).money).toEqual(f);
    expect(buildAdminView(s, new Set()).display.money).toEqual(f);
    expect(s.state.game2.amounts[0]!.cash).toBe(cash);
    run(s, { type: "display/setMoney", format: { unit: "", style: "oku" } });
    expect(s.state.display.money).toEqual({ unit: "", style: "oku" });
  });

  it("単位は6文字まで・数字や「億」「万」は使えない。操作は管理者のみ", () => {
    const s = sessionWithUsers(["a"]);
    expect(() => run(s, { type: "display/setMoney", format: { unit: "あいうえおかき", style: "oku" } })).toThrow("6文字以内");
    expect(() => run(s, { type: "display/setMoney", format: { unit: "万円", style: "oku" } })).toThrow("使えません");
    expect(() => run(s, { type: "display/setMoney", format: { unit: "円", style: "x" as "oku" } })).toThrow("区切り方");
    expect(() => s.dispatch(player("a"), { type: "display/setMoney", format: { unit: "G", style: "oku" } })).toThrow("管理者のみ");
  });
});

describe("廃止した機能の保存データ", () => {
  it("シークレットミッションの保存データがあっても読み込め、捨てられる。表示の設定は初期値で補う", () => {
    const old = { ...sessionWithUsers(["a"]).state, missions: { enabled: true, catalog: [], assignments: { a: "m1" }, achievements: {} } } as Record<string, unknown>;
    delete old.display;
    (old.scoring as Record<string, unknown>).missionPoints = 2;
    const s = normalizeState(JSON.parse(JSON.stringify(old)));
    expect("missions" in s).toBe(false);
    expect("missionPoints" in s.scoring).toBe(false);
    expect(s.scoring.pointsPerMedal).toBe(100);
    expect(s.display.money).toEqual(DEFAULT_MONEY_FORMAT);
    expect(s.game1.roomNames).toEqual(["チーム黄", "チーム小", "チーム花"]);
  });
});

describe("英雄ゲームの部屋の名前（使用教室）", () => {
  it("初期値はチーム黄・チーム小・チーム花。管理画面で変えられ、参加者の所属に出る", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    run(s, { type: "flow/setScreen", screen: "game1" }, { type: "game1/assign", userId: "a", room: 1 });
    const g = () => {
      const v = buildPlayerView(s.state, "a")!.game;
      if (v.screen !== "game1") throw new Error("game1 のはず");
      return v;
    };
    expect(g().myRoomName).toBe("チーム小");
    run(s, { type: "game1/setRoomNames", names: ["A室", " B室 ", "C室"] });
    expect(g().myRoomName).toBe("B室");
    expect(() => run(s, { type: "game1/setRoomNames", names: ["A室", "A室", "C室"] })).toThrow("重複");
    expect(() => run(s, { type: "game1/setRoomNames", names: ["A室", ""] })).toThrow("3チーム");
    expect(() => s.dispatch(player("a"), { type: "game1/setRoomNames", names: ["x", "y", "z"] })).toThrow("管理者のみ");
  });

  it("保存データのチーム名が以前の初期値（331・332・334教室）のままなら新しい初期値に、書き換えた名前はそのまま", () => {
    const st = JSON.parse(JSON.stringify(sessionWithUsers(["a"]).state));
    st.game1.roomNames = ["331教室", "332教室", "334教室"];
    expect(normalizeState(st).game1.roomNames).toEqual(["チーム黄", "チーム小", "チーム花"]);
    st.game1.roomNames = ["赤", "青", "緑"];
    expect(normalizeState(st).game1.roomNames).toEqual(["赤", "青", "緑"]);
  });
});
