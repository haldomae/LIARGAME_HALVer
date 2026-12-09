// 金額の表示と入力（密輸ゲーム）。内部の金額は「1 = 1円」の整数のまま扱い、表示だけを読みやすくする
// 例：10000000000 → 「100億円」、850000000 → 「8億5,000万円」

const OKU = 100_000_000;
const MAN = 10_000;

/** 金額を「100億円」「8億5,000万円」の形にする */
export function formatYen(n: number): string {
  if (!Number.isFinite(n)) return "-";
  const sign = n < 0 ? "−" : "";
  const abs = Math.round(Math.abs(n));
  if (abs === 0) return "0円";
  const oku = Math.floor(abs / OKU);
  const man = Math.floor((abs % OKU) / MAN);
  const yen = abs % MAN;
  const parts: string[] = [];
  if (oku) parts.push(`${oku.toLocaleString("ja-JP")}億`);
  if (man) parts.push(`${man.toLocaleString("ja-JP")}万`);
  if (yen) parts.push(yen.toLocaleString("ja-JP"));
  return `${sign}${parts.join("")}円`;
}

/**
 * 管理画面の入力を金額にする。読めなければ null
 * 「100億」「8億5000万」「8億5,000万円」「−2億」「1000000000」などを受け付ける
 */
export function parseYen(text: string): number | null {
  const t = text.replace(/[,，\s円]/g, "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/^[−ー－]/, "-");
  if (!t) return null;
  if (/^-?\d+$/.test(t)) return Number(t);
  const m = /^(-)?(?:(\d+(?:\.\d+)?)億)?(?:(\d+(?:\.\d+)?)万)?(\d+)?$/.exec(t);
  if (!m || (!m[2] && !m[3])) return null;
  const n = Number(m[2] ?? 0) * OKU + Number(m[3] ?? 0) * MAN + Number(m[4] ?? 0);
  if (!Number.isSafeInteger(Math.round(n))) return null;
  return (m[1] ? -1 : 1) * Math.round(n);
}
