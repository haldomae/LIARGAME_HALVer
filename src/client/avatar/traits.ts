// 自動生成アバターの組み合わせ（動物 × アクセサリー × 背景色）
// サーバーがユーザーごとに重複しない番号（seed）を付けるので、ここでは番号から組み合わせを決めるだけ。
// 8 × 8 × 8 = 512 通り。番号 0〜511 には必ず別々の組み合わせが割り当たる（それ以上は繰り返す）

export const ANIMALS = ["fox", "cat", "rabbit", "owl", "wolf", "bear", "raccoon", "mouse"] as const;
export const ACCESSORIES = ["tophat", "fedora", "mask", "shades", "glasses", "bowtie", "monocle", "visor"] as const;

export type Animal = (typeof ANIMALS)[number];
export type Accessory = (typeof ACCESSORIES)[number];

export const ANIMAL_LABELS: Record<Animal, string> = {
  fox: "キツネ",
  cat: "ネコ",
  rabbit: "ウサギ",
  owl: "フクロウ",
  wolf: "オオカミ",
  bear: "クマ",
  raccoon: "アライグマ",
  mouse: "ネズミ",
};

export const ACCESSORY_LABELS: Record<Accessory, string> = {
  tophat: "シルクハット",
  fedora: "中折れ帽",
  mask: "仮面",
  shades: "サングラス",
  glasses: "丸眼鏡",
  bowtie: "蝶ネクタイ",
  monocle: "片眼鏡",
  visor: "ディーラーのバイザー",
};

/** 背景色（彩度を抑えた単色）。紫・赤・青・ターコイズを中心に8色 */
export const BACKGROUNDS = [
  { name: "紫", color: "#5d4a7c" },
  { name: "赤", color: "#8f3b43" },
  { name: "青", color: "#3a5a8e" },
  { name: "ターコイズ", color: "#2a7874" },
  { name: "プラム", color: "#7b3d69" },
  { name: "緑", color: "#46694a" },
  { name: "からし", color: "#8f7434" },
  { name: "スレート", color: "#4c5566" },
] as const;

/** 共通の色：墨（目・アクセサリー）とクリーム（口元・ハイライト） */
export const INK = "#1d1921";
export const LIGHT = "#f5eadb";
/** ウサギの耳と鼻だけに使う色（ウサギは毛の色がクリームなので、1アイコン4色に収まる） */
export const PINK = "#e3a39c";

export const FUR: Record<Animal, string> = {
  fox: "#e2843d",
  cat: "#a3a7b4",
  rabbit: LIGHT,
  owl: "#c19563",
  wolf: "#7f8b9b",
  bear: "#9a6440",
  raccoon: "#aaa096",
  mouse: "#cfc6bd",
};

export const COMBINATIONS = ANIMALS.length * ACCESSORIES.length * BACKGROUNDS.length;

export interface AvatarTraits {
  animal: Animal;
  accessory: Accessory;
  background: string;
}

/**
 * 番号から組み合わせを決める。番号をそのまま並べると「隣の番号が同じ動物」になるため、
 * 512 と互いに素な数を掛けて並びを散らす（0〜511 の中では重複しない）
 */
export function traitsOf(seed: number): AvatarTraits {
  const n = ((Math.floor(seed) % COMBINATIONS) + COMBINATIONS) % COMBINATIONS;
  const i = (n * 373 + 101) % COMBINATIONS;
  return {
    animal: ANIMALS[i % ANIMALS.length]!,
    accessory: ACCESSORIES[Math.floor(i / ANIMALS.length) % ACCESSORIES.length]!,
    background: BACKGROUNDS[Math.floor(i / (ANIMALS.length * ACCESSORIES.length))]!.color,
  };
}
