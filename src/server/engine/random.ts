// 乱数を使う小さな処理（各ゲームで共通）

/** 並びをランダムに入れ替えた新しい配列を返す（元の配列は変えない） */
export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
