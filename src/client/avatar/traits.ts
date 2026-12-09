// 自動生成アバター（ミニマルな人物）の組み合わせ
// サーバーがユーザーごとに重複しない番号（seed）を付けるので、ここでは番号から見た目を決めるだけ。
//
// 各要素の種類の数を、互いに素（8・7・5・9・11・13）にしている。
// 番号をそれぞれの数で割った余りで要素を選ぶと（中国剰余定理により）、
// 番号 0 〜 積−1（360,360通り）の中では組み合わせが重複せず、隣り合う番号どうしでもすべての要素が変わる。
// 眼鏡を除いた5要素だけでも 27,720 通りが重複しない。

export const HAIR_STYLES = ["short", "sidepart", "bob", "long", "bun", "curly", "spiky", "ponytail"] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const HAIR_STYLE_LABELS: Record<HairStyle, string> = {
  short: "ショート",
  sidepart: "七三分け",
  bob: "ボブ",
  long: "ロング",
  bun: "おだんご",
  curly: "カーリー",
  spiky: "ツンツン",
  ponytail: "ポニーテール",
};

/** 髪の色（7色） */
export const HAIR_COLORS = [
  { name: "黒", color: "#2b2530" },
  { name: "こげ茶", color: "#4d3427" },
  { name: "茶", color: "#82573a" },
  { name: "赤茶", color: "#a24d31" },
  { name: "金", color: "#dcb76c" },
  { name: "グレー", color: "#aaa6a2" },
  { name: "紫", color: "#6e4470" },
] as const;

/** 肌の色（5色） */
export const SKIN_COLORS = [
  { name: "1", color: "#f4d8c3" },
  { name: "2", color: "#e9be9b" },
  { name: "3", color: "#cc926b" },
  { name: "4", color: "#9c6648" },
  { name: "5", color: "#6d4631" },
] as const;

/** 背景（彩度を抑えたカラフルな単色。9色） */
export const BACKGROUNDS = [
  { name: "紫", color: "#6c5c8e" },
  { name: "赤", color: "#a2545c" },
  { name: "青", color: "#4e6ea0" },
  { name: "ターコイズ", color: "#3f8b87" },
  { name: "からし", color: "#b09347" },
  { name: "緑", color: "#5e8360" },
  { name: "プラム", color: "#8b5583" },
  { name: "スレート", color: "#5e697a" },
  { name: "コーラル", color: "#bb755c" },
] as const;

/** 服の色（11色） */
export const CLOTHES_COLORS = [
  { name: "ネイビー", color: "#2e3a58" },
  { name: "れんが", color: "#8e3c3a" },
  { name: "ティール", color: "#2c6a5d" },
  { name: "山吹", color: "#d6a843" },
  { name: "生成り", color: "#ebe4d6" },
  { name: "チャコール", color: "#3c3c44" },
  { name: "すみれ", color: "#6e508f" },
  { name: "オリーブ", color: "#55783a" },
  { name: "テラコッタ", color: "#cb6c4b" },
  { name: "ブルー", color: "#3c6da3" },
  { name: "ローズ", color: "#a85b7d" },
] as const;

/** 眼鏡（13通りのうち、9通りは眼鏡なし。控えめなバリエーション） */
export const GLASSES_SLOTS = 13;
export type Glasses = "none" | "round" | "square";
const glassesOf = (n: number): Glasses => (n < 9 ? "none" : n < 11 ? "round" : "square");

export const GLASSES_LABELS: Record<Glasses, string> = { none: "なし", round: "丸眼鏡", square: "角眼鏡" };

/** 目・口・眼鏡の色 */
export const INK = "#2b2530";

export const COMBINATIONS = HAIR_STYLES.length * HAIR_COLORS.length * SKIN_COLORS.length * BACKGROUNDS.length * CLOTHES_COLORS.length * GLASSES_SLOTS;

export interface AvatarTraits {
  hairStyle: HairStyle;
  hairColor: string;
  skin: string;
  background: string;
  clothes: string;
  glasses: Glasses;
}

export function traitsOf(seed: number): AvatarTraits {
  const n = Math.max(0, Math.floor(seed));
  return {
    hairStyle: HAIR_STYLES[n % HAIR_STYLES.length]!,
    hairColor: HAIR_COLORS[n % HAIR_COLORS.length]!.color,
    skin: SKIN_COLORS[n % SKIN_COLORS.length]!.color,
    background: BACKGROUNDS[n % BACKGROUNDS.length]!.color,
    clothes: CLOTHES_COLORS[n % CLOTHES_COLORS.length]!.color,
    glasses: glassesOf(n % GLASSES_SLOTS),
  };
}
