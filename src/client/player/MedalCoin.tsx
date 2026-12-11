// メダル（金貨風）。SVG だけで描く（画像ファイルは使わない）
// - 有効なメダルはゴールド、無効なメダルは光沢を抑えたグレー（ポイント制ではグレードの色）
// - 有効なメダルはタップすると1.4秒だけ立体的に回転して元に戻る（通信・データの変更はしない）
// - 回転中のタップは無視する（連打で演出が重ならない）。常に動くアニメーションはない
import { useState } from "react";

export type CoinTone = "gold" | "invalid" | "standard" | "bronze" | "silver";

/** 色（明るい面・中間・暗い面・刻印・縁） */
const PALETTE: Record<CoinTone, { hi: string; mid: string; lo: string; ink: string; rim: string }> = {
  gold: { hi: "#fbeab0", mid: "#d8ab4f", lo: "#8c6420", ink: "#6a4812", rim: "#b98a2e" },
  invalid: { hi: "#a7a9ad", mid: "#7c7f85", lo: "#4b4e54", ink: "#3b3e44", rim: "#686b71" },
  // STANDARD（ブルーグレー）は SILVER と見分けやすいよう、青みを強めにする
  standard: { hi: "#cddcf0", mid: "#7590b8", lo: "#344a6e", ink: "#26385a", rim: "#5c7aa3" },
  bronze: { hi: "#f5cfa6", mid: "#bf7d44", lo: "#6d3f1b", ink: "#55300f", rim: "#9a6131" },
  silver: { hi: "#ffffff", mid: "#c3c9d1", lo: "#6f7780", ink: "#4c535c", rim: "#9aa2ac" },
};

const PETAL = "M0,-6 C9,-15 10,-30 0,-42 C-10,-30 -9,-15 0,-6Z";

/**
 * 金貨の絵。球体に見えないよう、平らな金属の板として描く
 * - 面：中心から広がる光（球体に見える）ではなく、斜めの平らなグラデーション
 * - 光沢：丸いハイライトではなく、面を斜めに横切る細い光の帯
 * - 縁：一段高い平らな輪（内側に明るい線・外側に暗い線）と、下側にだけ見える薄い側面（厚み）
 */
export function CoinFace({ tone, size }: { tone: CoinTone; size: number }) {
  const c = PALETTE[tone];
  const id = `hgt-coin-${tone}`;
  const matte = tone === "invalid";
  return (
    <svg width={size} height={size} viewBox="-100 -100 200 200" aria-hidden="true" className="nr-coin-svg">
      <defs>
        {/* 面：左上から右下への平らなグラデーション */}
        <linearGradient id={`${id}-face`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.hi} />
          <stop offset=".45" stopColor={c.mid} />
          <stop offset=".7" stopColor={c.hi} stopOpacity={matte ? 0.6 : 0.9} />
          <stop offset="1" stopColor={c.mid} />
        </linearGradient>
        {/* 縁：面と逆向きのグラデーションで、一段高い輪に見せる */}
        <linearGradient id={`${id}-rim`} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={c.hi} />
          <stop offset=".5" stopColor={c.rim} />
          <stop offset="1" stopColor={c.lo} />
        </linearGradient>
        {/* 光沢：面を斜めに横切る光の帯 */}
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="1">
          <stop offset=".28" stopColor="#fff" stopOpacity="0" />
          <stop offset=".36" stopColor="#fff" stopOpacity={matte ? 0.08 : 0.42} />
          <stop offset=".44" stopColor="#fff" stopOpacity="0" />
          <stop offset=".52" stopColor="#fff" stopOpacity={matte ? 0.04 : 0.18} />
          <stop offset=".56" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <circle r="80" />
        </clipPath>
      </defs>
      {/* 厚み（下側にだけ見える薄い側面） */}
      <circle cy="4" r="96" fill={c.lo} />
      {/* 縁（平らな輪とギザ） */}
      <circle r="96" fill={`url(#${id}-rim)`} />
      <g stroke={c.ink} strokeOpacity=".4" strokeWidth="1.4">
        {Array.from({ length: 72 }, (_, i) => (
          <line key={i} x1="0" y1="-95" x2="0" y2="-89" transform={`rotate(${i * 5})`} />
        ))}
      </g>
      <circle r="88" fill="none" stroke={c.lo} strokeOpacity=".7" strokeWidth="1.2" />
      {/* 面（縁より一段低い平らな板） */}
      <circle r="84" fill={c.lo} fillOpacity=".55" />
      <circle r="82" fill={`url(#${id}-face)`} />
      <circle r="82" fill="none" stroke={c.hi} strokeOpacity={matte ? 0.25 : 0.6} strokeWidth="1" />
      <circle r="72" fill="none" stroke={c.ink} strokeOpacity=".35" strokeWidth="1" strokeDasharray="2 3" />
      {/* 花の刻印 */}
      <g fill="none" stroke={c.ink} strokeOpacity=".5" strokeWidth="1.4">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={PETAL} transform={`rotate(${i * 45 + 22.5}) translate(0,-22)`} />
        ))}
      </g>
      {/* HGT の刻印（浮き彫り風：明るい影と暗い影を重ねる） */}
      <g fontFamily="'Cormorant Garamond', 'Times New Roman', serif" fontWeight="600" fontSize="50" textAnchor="middle" letterSpacing="2">
        <text x="1.2" y="19.2" fill={c.hi} fillOpacity={matte ? 0.25 : 0.7}>
          HGT
        </text>
        <text x="0" y="18" fill={c.ink} fillOpacity=".85">
          HGT
        </text>
      </g>
      <text y="46" fontFamily="'Cormorant Garamond', 'Times New Roman', serif" fontSize="11" letterSpacing="3" textAnchor="middle" fill={c.ink} fillOpacity=".7">
        HAL GAMING TOMOE
      </text>
      {/* 光沢（面の中だけ） */}
      <rect x="-100" y="-100" width="200" height="200" fill={`url(#${id}-shine)`} clipPath={`url(#${id}-clip)`} />
    </svg>
  );
}

/** タップで回転するメダル。無効なメダルは回転しない */
export function MedalCoin({ tone, size = 44, label }: { tone: CoinTone; size?: number; label?: string }) {
  const [spinning, setSpinning] = useState(false);
  const canSpin = tone !== "invalid";
  return (
    <button
      type="button"
      className={`nr-coin ${spinning ? "is-spinning" : ""}`}
      style={{ width: size, height: size }}
      aria-label={label}
      disabled={!canSpin}
      // 回転中は無視する（連打しても演出は1回ずつ）
      onClick={() => canSpin && !spinning && setSpinning(true)}
      onAnimationEnd={() => setSpinning(false)}
    >
      <span className="nr-coin-inner">
        <CoinFace tone={tone} size={size} />
      </span>
    </button>
  );
}
