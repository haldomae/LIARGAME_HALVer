// 装飾（ロゴ・花紋・角飾り）。画像ファイルを使わず、文字と SVG で描く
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

const PETAL = "M0,-10 C20,-32 21,-68 0,-96 C-21,-68 -20,-32 0,-10Z";
const INNER_PETAL = "M0,-10 C12,-24 13,-46 0,-64 C-13,-46 -12,-24 0,-10Z";

/** 花紋（8枚の外花弁＋8枚の内花弁）。線だけの透かし模様 */
export function Lotus({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="-100 -100 200 200" fill="none" stroke="currentColor" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <path key={`o${i}`} d={PETAL} transform={`rotate(${i * 45})`} vectorEffect="non-scaling-stroke" />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <path key={`i${i}`} d={INNER_PETAL} transform={`rotate(${i * 45 + 22.5})`} vectorEffect="non-scaling-stroke" />
      ))}
      <circle r="9" vectorEffect="non-scaling-stroke" />
      <circle r="3" vectorEffect="non-scaling-stroke" />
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
        <h1 className="nr-emblem-title">HGT</h1>
        <p className="nr-emblem-sub">HAL GAMING TOMOE</p>
      </div>
    </div>
  );
}
