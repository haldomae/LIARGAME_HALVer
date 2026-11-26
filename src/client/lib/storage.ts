// ログイン情報をブラウザに保存する（リロードしても再ログイン不要にするため）
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 保存できない環境では毎回ログインしてもらう
  }
}
