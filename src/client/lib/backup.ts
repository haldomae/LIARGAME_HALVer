// バックアップの保存・復元（管理画面）。管理キーをヘッダーで送り、/api/backup を使う

/** 今の状態を JSON ファイルとしてダウンロードする */
export async function downloadBackup(adminKey: string): Promise<string> {
  const res = await fetch("/api/backup", { headers: { "X-Admin-Key": adminKey }, cache: "no-store" });
  if (!res.ok) throw new Error(await errorText(res, "バックアップを取得できませんでした"));
  const blob = await res.blob();
  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" }).replace(/[-: ]/g, "").slice(0, 12);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `hgt-backup-${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return `保存しました（${a.download}、${Math.ceil(blob.size / 1024)}KB）`;
}

/** 保存した JSON ファイルから状態を戻す */
export async function restoreBackup(adminKey: string, operator: string, file: File): Promise<string> {
  const res = await fetch("/api/backup", {
    method: "POST",
    headers: { "X-Admin-Key": adminKey, "X-Operator": encodeURIComponent(operator), "Content-Type": "application/json" },
    body: await file.text(),
  });
  if (!res.ok) throw new Error(await errorText(res, "復元できませんでした"));
  return "復元しました。全員の画面に反映されています";
}

async function errorText(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ?? `${fallback}（${res.status}）`;
}
