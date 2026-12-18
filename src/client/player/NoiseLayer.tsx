// 背景のアナログ映像ノイズ（フィルムグレイン・走査線・定期的な横ノイズ）
// - 文字やボタンより背面に置き、操作の邪魔をしない（pointer-events: none）
// - 横ノイズは 7〜15 秒に1回、0.3〜0.55 秒だけ。数本の白い筋と、画面全体のわずかな暗転を出す
//   （参考：待機画面の動画）。transform と opacity だけを動かし、端末の負荷を抑える
// - 画面が非表示の間と、端末の「視差効果を減らす」設定（prefers-reduced-motion）では出さない
import { useEffect, useState, type CSSProperties } from "react";

interface Burst {
  key: number;
  ms: number;
  streaks: { top: number; left: number; width: number; height: number }[];
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function makeBurst(): Burst {
  const n = Math.round(rand(4, 9));
  return {
    key: Date.now(),
    ms: Math.round(rand(300, 550)),
    streaks: Array.from({ length: n }, () => ({ top: rand(3, 97), left: rand(-10, 40), width: rand(25, 90), height: rand(1, 3) })),
  };
}

export function NoiseLayer() {
  const [burst, setBurst] = useState<Burst | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let clear: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      timer = setTimeout(fire, rand(7000, 15000));
    };
    const fire = () => {
      if (document.visibilityState === "visible" && !reduce?.matches) {
        const b = makeBurst();
        setBurst(b);
        clear = setTimeout(() => setBurst(null), b.ms);
      }
      schedule();
    };
    schedule();
    return () => {
      clearTimeout(timer);
      clearTimeout(clear);
    };
  }, []);

  return (
    <div className="nr-noise" aria-hidden="true">
      <div className="nr-noise-grain" />
      <div className="nr-noise-scan" />
      {burst && (
        <div key={burst.key} className="nr-noise-burst" style={{ "--ms": `${burst.ms}ms` } as CSSProperties}>
          {burst.streaks.map((s, i) => (
            <span key={i} className="nr-noise-streak" style={{ top: `${s.top}%`, left: `${s.left}%`, width: `${s.width}%`, height: `${s.height}px` }} />
          ))}
        </div>
      )}
    </div>
  );
}
