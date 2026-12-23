// 装飾（ロゴ・花紋・角飾り）。画像ファイルを使わず、文字と SVG で描く
import type { CSSProperties } from "react";
// 色は CSS の currentColor（＝ CSS 変数）に従う。参加者画面と投影画面で共用する

/** 「HGT / HAL GAMING TOMOE」のロゴ（横組み） */
export function HgtLogo() {
  return (
    <div className="nr-logo" aria-label="HGT HAL GAMING TOMOE">
      <span className="nr-logo-mark">HGT</span>
      <span className="nr-logo-sub">
        HAL GAMING
        <br />
        TOMOE
      </span>
    </div>
  );
}

// 花紋（参考動画のような、葉脈の入った花弁と、点の付いた雄しべ）
// 一度描くだけの静止した SVG なので、細かくしても動かしている間の負荷は増えない
// 花弁は先を少し丸めた幅の広い形にして、参考動画のような重なった花びらにする
const OUTER = "M0,-16 C22,-28 36,-56 4,-92 Q0,-97 -4,-92 C-36,-56 -22,-28 0,-16Z";
const OUTER_VEINS = "M0,-22 C3,-48 2,-70 0,-86 M0,-34 C9,-46 15,-58 18,-68 M0,-34 C-9,-46 -15,-58 -18,-68 M0,-50 C6,-60 10,-70 11,-78 M0,-50 C-6,-60 -10,-70 -11,-78";
const INNER = "M0,-13 C16,-24 25,-44 3,-68 Q0,-72 -3,-68 C-25,-44 -16,-24 0,-13Z";
const INNER_VEINS = "M0,-18 C2,-36 2,-52 0,-64 M0,-28 C7,-38 11,-46 12,-54 M0,-28 C-7,-38 -11,-46 -12,-54";
/** 雄しべ：中心から伸びる細い線と、先の小さな点（角度と長さを少しずつ変える） */
const STAMENS = Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * Math.PI * 2 + (i % 2 ? 0.06 : -0.04);
  const r = 15 + (i % 3) * 4 + (i % 5 === 0 ? 3 : 0);
  return { x: +(Math.sin(a) * r).toFixed(2), y: +(-Math.cos(a) * r).toFixed(2), d: 1.1 + (i % 3) * 0.35 };
});

/** 花紋（10枚の外花弁＋10枚の内花弁に葉脈、中心に雄しべ）。線だけの透かし模様 */
export function Lotus({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="-100 -100 200 200" fill="none" stroke="currentColor" aria-hidden="true">
      <g className="lotus-petal">
        {Array.from({ length: 10 }, (_, i) => (
          <path key={`o${i}`} d={OUTER} transform={`rotate(${i * 36 + 18})`} vectorEffect="non-scaling-stroke" />
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <path key={`i${i}`} d={INNER} transform={`rotate(${i * 36})`} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      <g className="lotus-vein">
        {Array.from({ length: 10 }, (_, i) => (
          <path key={`ov${i}`} d={OUTER_VEINS} transform={`rotate(${i * 36 + 18})`} vectorEffect="non-scaling-stroke" />
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <path key={`iv${i}`} d={INNER_VEINS} transform={`rotate(${i * 36})`} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      <g className="lotus-stamen">
        {STAMENS.map((p, i) => (
          <line key={`l${i}`} x1="0" y1="0" x2={p.x} y2={p.y} vectorEffect="non-scaling-stroke" />
        ))}
        {STAMENS.map((p, i) => (
          <circle key={`c${i}`} cx={p.x} cy={p.y} r={p.d} fill="currentColor" stroke="none" />
        ))}
        <circle r="4" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

/** 四隅の角飾り（親要素に position: relative が必要） */
export function Corners() {
  return (
    <>
      <span className="nr-corner nr-corner-tl" aria-hidden="true" />
      <span className="nr-corner nr-corner-tr" aria-hidden="true" />
      <span className="nr-corner nr-corner-bl" aria-hidden="true" />
      <span className="nr-corner nr-corner-br" aria-hidden="true" />
    </>
  );
}

/** 花紋の上に「HGT / HAL GAMING TOMOE」を重ねたエンブレム（待機・ログイン・投影画面） */
export function HgtEmblem({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`nr-emblem ${compact ? "is-compact" : ""}`}>
      <Lotus className="nr-emblem-lotus" />
      <div className="nr-emblem-body">
        {/* 1文字ずつ順番に回転させる（CSS の transform だけで動かす。端末の「視差効果を減らす」では止める） */}
        <h1 className="nr-emblem-title" aria-label="HGT">
          {["H", "G", "T"].map((ch, i) => (
            <span key={ch} className="nr-flip" style={{ "--i": i } as CSSProperties} aria-hidden="true">
              {ch}
            </span>
          ))}
        </h1>
        <p className="nr-emblem-sub">HAL GAMING TOMOE</p>
      </div>
    </div>
  );
}
