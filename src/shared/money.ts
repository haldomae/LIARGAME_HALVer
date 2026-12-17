// 金額の表示と入力（密輸ゲーム）。内部の金額は「1 = 1円」の整数のまま扱い、表示だけを読みやすくする
// 例：10000000000 → 「100億円」、850000000 → 「8億5,000万円」
// 表示の単位・形式は管理画面で切り替えられる（MoneyFormat）。計算と保存する値は変えない

/**
 * 金額の表示形式（2026-12-15 追加）
 * - unit：数字の後ろに付ける単位（"円"、任意の単位、"" なら単位なし）
 * - style：oku = 「8億5,000万」のように億・万で区切る / comma = 「850,000,000」のように3桁区切り
 */
export interface MoneyFormat {
  unit: string;
  style: "oku" | "comma";
}

/** 初期値は「108億5,000万」（単位なし・億万。2026-12-17：「円」は必須にしない） */
export const DEFAULT_MONEY_FORMAT: MoneyFormat = { unit: "", style: "oku" };

/** 単位の最大文字数 */
export const MONEY_UNIT_MAX = 6;

/**
 * 画面で使う表示形式。画面データ（view.money）が届くたびに setMoneyFormat で切り替える
 * （サーバーの操作ログは初期値の「円」で書く）
 */
let current: MoneyFormat = DEFAULT_MONEY_FORMAT;
export function setMoneyFormat(f: MoneyFormat | undefined | null): void {
  current = f ?? DEFAULT_MONEY_FORMAT;
}
export function getMoneyFormat(): MoneyFormat {
  return current;
}

const OKU = 100_000_000;
const MAN = 10_000;

/** 金額を表示形式に合わせる（初期値は「100億円」「8億5,000万円」の形） */
export function formatYen(n: number, format: MoneyFormat = current): string {
  if (!Number.isFinite(n)) return "-";
  const sign = n < 0 ? "−" : "";
  const abs = Math.round(Math.abs(n));
  const unit = format.unit;
  if (format.style === "comma") return `${sign}${abs.toLocaleString("ja-JP")}${unit}`;
  if (abs === 0) return `0${unit}`;
  const oku = Math.floor(abs / OKU);
  const man = Math.floor((abs % OKU) / MAN);
  const yen = abs % MAN;
  const parts: string[] = [];
  if (oku) parts.push(`${oku.toLocaleString("ja-JP")}億`);
  if (man) parts.push(`${man.toLocaleString("ja-JP")}万`);
  if (yen) parts.push(yen.toLocaleString("ja-JP"));
  return `${sign}${parts.join("")}${unit}`;
}

/**
 * 管理画面の入力を金額にする。読めなければ null
 * 「100億」「8億5000万」「8億5,000万円」「−2億」「1000000000」などを受け付ける
 */
export function parseYen(text: string): number | null {
  // 今の単位（任意の単位）が付いていても読めるようにする
  const u = current.unit.trim();
  const t = (u ? text.split(u).join("") : text).replace(/[,，\s円]/g, "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/^[−ー－]/, "-");
  if (!t) return null;
  if (/^-?\d+$/.test(t)) return Number(t);
  const m = /^(-)?(?:(\d+(?:\.\d+)?)億)?(?:(\d+(?:\.\d+)?)万)?(\d+)?$/.exec(t);
  if (!m || (!m[2] && !m[3])) return null;
  const n = Number(m[2] ?? 0) * OKU + Number(m[3] ?? 0) * MAN + Number(m[4] ?? 0);
  if (!Number.isSafeInteger(Math.round(n))) return null;
  return (m[1] ? -1 : 1) * Math.round(n);
}
