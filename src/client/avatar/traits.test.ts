import { describe, expect, it } from "vitest";
import { COMBINATIONS, traitsOf } from "./traits";

describe("自動生成アバターの組み合わせ", () => {
  it("512通り以上ある", () => {
    expect(COMBINATIONS).toBeGreaterThanOrEqual(512);
  });

  it("番号 0〜1999 の見た目は重複しない（ユーザーごとの番号は重複しないので、見た目も重複しない）", () => {
    const keys = new Set(Array.from({ length: 2000 }, (_, i) => JSON.stringify(traitsOf(i))));
    expect(keys.size).toBe(2000);
  });

  it("眼鏡を除いても、番号 0〜27719 の見た目は重複しない", () => {
    const keys = new Set(
      Array.from({ length: 27720 }, (_, i) => {
        const t = traitsOf(i);
        return [t.hairStyle, t.hairColor, t.skin, t.background, t.clothes].join();
      }),
    );
    expect(keys.size).toBe(27720);
  });

  it("隣り合う番号では、髪型・髪の色・肌・背景・服がすべて変わる（同じ部屋で並んでも見分けやすい）", () => {
    for (let i = 0; i < 600; i++) {
      const a = traitsOf(i);
      const b = traitsOf(i + 1);
      expect([a.hairStyle !== b.hairStyle, a.hairColor !== b.hairColor, a.skin !== b.skin, a.background !== b.background, a.clothes !== b.clothes]).toEqual([true, true, true, true, true]);
    }
  });

  it("同じ番号からは常に同じ見た目になる（再ログインしても変わらない）", () => {
    expect(traitsOf(123)).toEqual(traitsOf(123));
  });
});
