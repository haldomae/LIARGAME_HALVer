// 参加者のログインに使う ID（運営が決めて、黒い封筒で配る）の照合
// ID は本人以外に見せない（参加者・中継画面のデータには入れない）。総当たりはサーバーのログイン試行の制限で防ぐ
import type { UserId } from "../../../shared/types";

/** 入力された ID を比べられる形にそろえる（全角→半角・大文字→小文字・記号や空白を除く） */
export function canonicalPassword(input: string): string {
  return input.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** ログインに使う ID からユーザーを探す（見つからなければ null） */
export function findUserByPassword(credentials: Record<UserId, { password: string }>, input: string): UserId | null {
  const c = canonicalPassword(input);
  if (c.length < 4) return null;
  for (const [id, cred] of Object.entries(credentials)) {
    if (canonicalPassword(cred.password) === c) return id;
  }
  return null;
}
