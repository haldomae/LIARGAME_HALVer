// 自動生成アバターのデザイン確認用（/avatars）。ゲームの進行とは関係なく、サーバーにも接続しない
import { useState } from "react";
import { Avatar, AvatarSvg } from "../avatar/Avatar";
import { ACCESSORIES, ACCESSORY_LABELS, ANIMALS, ANIMAL_LABELS, BACKGROUNDS, COMBINATIONS, traitsOf } from "../avatar/traits";
import "../avatar/preview.css";

const SIZES = [24, 32, 48, 72, 120] as const;

export function AvatarPreviewPage() {
  const [count, setCount] = useState(120);
  const seeds = Array.from({ length: count }, (_, i) => i);
  const keys = new Set(seeds.map((s) => JSON.stringify(traitsOf(s))));
  return (
    <div className="avp">
      <header className="avp-head">
        <h1>自動生成アバター</h1>
        <p>
          動物 {ANIMALS.length} 種 × アクセサリー {ACCESSORIES.length} 種 × 背景 {BACKGROUNDS.length} 色 = {COMBINATIONS} 通り。
          ユーザーには作成順に重複しない番号が付き、番号から組み合わせが決まります。
        </p>
      </header>

      <section>
        <h2>動物 × アクセサリー</h2>
        <div className="avp-matrix-wrap">
          <table className="avp-matrix">
            <thead>
              <tr>
                <th></th>
                {ACCESSORIES.map((a) => (
                  <th key={a}>{ACCESSORY_LABELS[a]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ANIMALS.map((animal, ai) => (
                <tr key={animal}>
                  <th>{ANIMAL_LABELS[animal]}</th>
                  {ACCESSORIES.map((acc, ci) => (
                    <td key={acc}>
                      <span className="hgt-av avp-cell">
                        <AvatarSvg animal={animal} accessory={acc} background={BACKGROUNDS[(ai + ci) % BACKGROUNDS.length]!.color} />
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
        <h2>背景色</h2>
        <div className="avp-row">
          {BACKGROUNDS.map((b, i) => (
            <figure key={b.name}>
              <span className="hgt-av avp-cell">
                <AvatarSvg animal={ANIMALS[i]!} accessory={ACCESSORIES[(i + 3) % ACCESSORIES.length]!} background={b.color} />
              </span>
              <figcaption>
                {b.name}
                <br />
                <code>{b.color}</code>
              </figcaption>
            </figure>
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
            {[60, 120, 240, 512].map((n) => (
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
