import { describe, expect, it } from "vitest";
import { formatYen, parseYen } from "./money";

describe("金額の表示", () => {
  it("億・万の単位で読みやすくする（初期値は単位なし）", () => {
    expect(formatYen(10_000_000_000)).toBe("100億");
    expect(formatYen(10_850_000_000)).toBe("108億5,000万");
    expect(formatYen(850_000_000)).toBe("8億5,000万");
    expect(formatYen(50_000_000)).toBe("5,000万");
    expect(formatYen(123_456_789)).toBe("1億2,345万6,789");
    expect(formatYen(0)).toBe("0");
    expect(formatYen(-200_000_000)).toBe("−2億");
  });
});

describe("金額の入力", () => {
  it("億・万の書き方と数字のどちらでも読める", () => {
    expect(parseYen("100億")).toBe(10_000_000_000);
    expect(parseYen("8億5000万")).toBe(850_000_000);
    expect(parseYen("8億5,000万円")).toBe(850_000_000);
    expect(parseYen("1.5億")).toBe(150_000_000);
    expect(parseYen("5000万")).toBe(50_000_000);
    expect(parseYen("１０億")).toBe(1_000_000_000);
    expect(parseYen("1000000000")).toBe(1_000_000_000);
    expect(parseYen("−2億")).toBe(-200_000_000);
  });
  it("読めない入力は null", () => {
    expect(parseYen("")).toBeNull();
    expect(parseYen("abc")).toBeNull();
    expect(parseYen("億")).toBeNull();
  });
});
