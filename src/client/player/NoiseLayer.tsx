// 背景のアナログ映像ノイズ（フィルムグレイン・走査線・不定期の横ノイズ）
// - 文字やボタンより背面に置き、操作の邪魔をしない（pointer-events: none）
// - 横ノイズは 6〜18 秒に1回、0.15〜0.35 秒だけ。transform と opacity だけを動かし端末の負荷を抑える
// - 画面が非表示の間と、端末の「視差効果を減らす」設定（prefers-reduced-motion）では横ノイズを出さない
import { useEffect, useState } from "react";

interface Glitch {
  key: number;
  top: number;
  height: number;
  ms: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export function NoiseLayer() {
  const [glitch, setGlitch] = useState<Glitch | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let clear: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      timer = setTimeout(fire, rand(6000, 18000));
    };
    const fire = () => {
      if (document.visibilityState === "visible" && !reduce?.matches) {
        const ms = Math.round(rand(150, 350));
        setGlitch({ key: Date.now(), top: rand(5, 85), height: rand(2, 9), ms });
        clear = setTimeout(() => setGlitch(null), ms);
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
      {glitch && (
        <div
          key={glitch.key}
          className="nr-noise-glitch"
          style={{ top: `${glitch.top}%`, height: `${glitch.height}%`, animationDuration: `${glitch.ms}ms` }}
        />
      )}
    </div>
  );
}
