// 自動生成アバターのデザイン確認用（/avatars・開発環境のみ）。ゲームの進行とは関係なく、サーバーにも接続しない
import { useState } from "react";
import { Avatar, AvatarSvg } from "../avatar/Avatar";
import {
  BACKGROUNDS,
  CLOTHES_COLORS,
  COMBINATIONS,
  GLASSES_LABELS,
  HAIR_COLORS,
  HAIR_STYLES,
  HAIR_STYLE_LABELS,
  SKIN_COLORS,
  traitsOf,
  type AvatarTraits,
  type Glasses,
} from "../avatar/traits";
import "../avatar/preview.css";

const SIZES = [24, 32, 48, 72, 120] as const;
/** 一覧の見本で、変えない要素の値 */
const BASE: AvatarTraits = {
  hairStyle: "short",
  hairColor: HAIR_COLORS[1].color,
  skin: SKIN_COLORS[1].color,
  background: BACKGROUNDS[2].color,
  clothes: CLOTHES_COLORS[4].color,
  glasses: "none",
};

function Sample(props: Partial<AvatarTraits> & { caption?: string; sub?: string }) {
  const { caption, sub, ...t } = props;
  return (
    <figure>
      <span className="hgt-av avp-cell">
        <AvatarSvg {...BASE} {...t} />
      </span>
      {caption && (
        <figcaption>
          {caption}
          {sub && (
            <>
              <br />
              <code>{sub}</code>
            </>
          )}
        </figcaption>
      )}
    </figure>
  );
}

export function AvatarPreviewPage() {
  const [count, setCount] = useState(120);
  const seeds = Array.from({ length: count }, (_, i) => i);
  const keys = new Set(seeds.map((s) => JSON.stringify(traitsOf(s))));
  return (
    <div className="avp">
      <header className="avp-head">
        <h1>自動生成アバター</h1>
        <p>
          髪型 {HAIR_STYLES.length} × 髪の色 {HAIR_COLORS.length} × 肌の色 {SKIN_COLORS.length} × 背景 {BACKGROUNDS.length} × 服の色 {CLOTHES_COLORS.length} × 眼鏡の枠 13 ={" "}
          {COMBINATIONS.toLocaleString()} 通り。ユーザーには作成順に重複しない番号が付き、番号から見た目が決まります（隣り合う番号ではすべての要素が変わります）。
        </p>
      </header>

      <section>
        <h2>髪型 × 髪の色</h2>
        <div className="avp-matrix-wrap">
          <table className="avp-matrix">
            <thead>
              <tr>
                <th></th>
                {HAIR_COLORS.map((c) => (
                  <th key={c.name}>{c.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {HAIR_STYLES.map((style, si) => (
                <tr key={style}>
                  <th>{HAIR_STYLE_LABELS[style]}</th>
                  {HAIR_COLORS.map((c, ci) => (
                    <td key={c.name}>
                      <span className="hgt-av avp-cell">
                        <AvatarSvg
                          {...BASE}
                          hairStyle={style}
                          hairColor={c.color}
                          skin={SKIN_COLORS[(si + ci) % SKIN_COLORS.length]!.color}
                          background={BACKGROUNDS[(si * 2 + ci) % BACKGROUNDS.length]!.color}
                          clothes={CLOTHES_COLORS[(si + ci * 3) % CLOTHES_COLORS.length]!.color}
                        />
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>肌の色</h2>
        <div className="avp-row">
          {SKIN_COLORS.map((c, i) => (
            <Sample key={c.name} skin={c.color} hairStyle={HAIR_STYLES[i]!} caption={`肌 ${c.name}`} sub={c.color} />
          ))}
        </div>
      </section>

      <section>
        <h2>服の色</h2>
        <div className="avp-row">
          {CLOTHES_COLORS.map((c) => (
            <Sample key={c.name} clothes={c.color} caption={c.name} sub={c.color} />
          ))}
        </div>
      </section>

      <section>
        <h2>背景色</h2>
        <div className="avp-row">
          {BACKGROUNDS.map((b) => (
            <Sample key={b.name} background={b.color} caption={b.name} sub={b.color} />
          ))}
        </div>
      </section>

      <section>
        <h2>眼鏡</h2>
        <div className="avp-row">
          {(["none", "round", "square"] as Glasses[]).map((g) => (
            <Sample key={g} glasses={g} hairStyle="bob" caption={GLASSES_LABELS[g]} />
          ))}
        </div>
      </section>

      <section>
        <h2>表示サイズ</h2>
        <div className="avp-row avp-sizes">
          {SIZES.map((size) => (
            <figure key={size}>
              <Avatar avatar={{ seed: 7, photo: null }} size={size} />
              <figcaption>{size}px</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section>
        <h2>
          番号 0〜{count - 1} の割り当て
          <span className={keys.size === count ? "avp-ok" : "avp-ng"}>{keys.size === count ? `重複なし（${count} 人）` : `重複あり：${count - keys.size} 件`}</span>
        </h2>
        <label className="avp-count">
          人数
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[60, 120, 240, 512, 1000].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <div className="avp-grid">
          {seeds.map((seed) => (
            <figure key={seed}>
              <Avatar avatar={{ seed, photo: null }} size={56} />
              <figcaption>{seed}</figcaption>
            </figure>
          ))}
        </div>
      </section>
    </div>
  );
}
