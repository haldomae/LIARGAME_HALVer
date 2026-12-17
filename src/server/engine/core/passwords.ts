// 参加者のログイン用パスワード（黒い封筒で配る）
// 覚えやすく入力しやすいように「英単語2つ＋数字4桁」（例：maple-river-4821）にする。
// 単語は短い一般的な英単語だけを使い、紛らわしい文字（l と 1、o と 0 など）が並ばないようにしている。
// 組み合わせは約 3億3千万通り。総当たりはサーバーのログイン試行の制限（1分あたりの失敗回数）で防ぐ
import type { UserId } from "../../../shared/types";

const WORDS = [
  "apple", "arrow", "badge", "baker", "bamboo", "banana", "basket", "beach", "berry", "bird",
  "black", "blue", "board", "boat", "bread", "brick", "bridge", "brown", "brush", "bubble",
  "cabin", "cake", "camera", "candy", "canyon", "carrot", "castle", "cat", "cedar", "chair",
  "cherry", "circle", "cloud", "clover", "coast", "cocoa", "comet", "coral", "cotton", "crane",
  "crown", "cube", "dance", "delta", "desert", "diamond", "dog", "dolphin", "dragon", "dream",
  "eagle", "earth", "echo", "ember", "falcon", "feather", "field", "flame", "flower", "forest",
  "fox", "frost", "garden", "ginger", "glass", "globe", "gold", "grape", "green", "guitar",
  "harbor", "hat", "hawk", "honey", "horse", "house", "island", "ivory", "jacket", "jade",
  "jelly", "jungle", "kettle", "king", "kite", "koala", "lake", "lamp", "lemon", "lion",
  "lotus", "lucky", "magic", "mango", "maple", "marble", "melon", "meteor", "mint", "mirror",
  "moon", "mountain", "music", "navy", "nest", "night", "noble", "north", "ocean", "olive",
  "orange", "orbit", "otter", "owl", "panda", "paper", "parade", "peach", "pearl", "pepper",
  "piano", "pilot", "pine", "planet", "plum", "pocket", "polar", "pony", "puzzle", "queen",
  "rabbit", "rain", "rainbow", "raven", "red", "river", "robin", "rocket", "rose", "ruby",
  "sail", "salmon", "sand", "silver", "sky", "smile", "snow", "solar", "spark", "spring",
  "star", "stone", "storm", "sugar", "summer", "sun", "swan", "table", "tiger", "toast",
  "topaz", "tower", "train", "travel", "tree", "tulip", "turtle", "umbrella", "unicorn", "valley",
  "velvet", "violet", "voyage", "wagon", "water", "whale", "wind", "winter", "wolf", "wonder",
  "yellow", "yogurt", "zebra",
] as const;

/** 0 以上 n 未満の乱数（暗号用の乱数を使う） */
function randomInt(n: number): number {
  const buf = new Uint32Array(1);
  // 偏りをなくすため、n の倍数に収まらない値は引き直す
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return buf[0]! % n;
}

/** 入力されたパスワードを比べられる形にそろえる（全角→半角・大文字→小文字・記号や空白を除く） */
export function canonicalPassword(input: string): string {
  return input.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** 新しいパスワードを作る。used（そろえた形）と重ならないものを返す */
export function generatePassword(used: ReadonlySet<string>): string {
  for (let i = 0; i < 1000; i++) {
    const a = WORDS[randomInt(WORDS.length)]!;
    let b = WORDS[randomInt(WORDS.length)]!;
    while (b === a) b = WORDS[randomInt(WORDS.length)]!;
    const pw = `${a}-${b}-${1000 + randomInt(9000)}`;
    if (!used.has(canonicalPassword(pw))) return pw;
  }
  throw new Error("パスワードを作れませんでした");
}

/** パスワードからユーザーを探す（見つからなければ null） */
export function findUserByPassword(credentials: Record<UserId, { password: string }>, input: string): UserId | null {
  const c = canonicalPassword(input);
  if (c.length < 6) return null;
  for (const [id, cred] of Object.entries(credentials)) {
    if (canonicalPassword(cred.password) === c) return id;
  }
  return null;
}
