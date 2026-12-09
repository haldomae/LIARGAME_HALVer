// プロフィール画像。管理者が設定した画像があればそれを、なければ番号から自動生成したアバター（SVG）を表示する
// 円形に切り抜いて表示する。外部の画像生成サービスは使わない
import { memo, useState, type CSSProperties } from "react";
import { PHOTO_SIZE } from "../../shared/photo";
import type { AvatarRef } from "../../shared/types";
import { INK, traitsOf, type AvatarTraits, type HairStyle } from "./traits";
import "./avatar.css";

/** プロフィール画像の取得先 */
export const photoUrl = (photo: string) => `/avatar/${photo}`;

export const Avatar = memo(function Avatar(props: {
  avatar: AvatarRef;
  size?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  const { avatar } = props;
  // 画像が取得できなかったとき（削除済みなど）は、自動生成のアバターに切り替える
  const [broken, setBroken] = useState<string | null>(null);
  const photo = avatar.photo && avatar.photo !== broken ? avatar.photo : null;
  const style =
    props.size !== undefined
      ? { width: props.size, height: props.size, ...props.style }
      : props.style;
  return (
    <span
      className={`hgt-av ${props.className ?? ""}`}
      style={style}
      aria-hidden="true"
    >
      {photo ? (
        <img
          src={photoUrl(photo)}
          alt=""
          width={PHOTO_SIZE}
          height={PHOTO_SIZE}
          // 画面外（スクロールしないと見えない一覧の下のほう）の画像は、見える位置に来るまで読み込まない
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBroken(photo)}
        />
      ) : (
        <GeneratedAvatar seed={avatar.seed} />
      )}
    </span>
  );
});

export const GeneratedAvatar = memo(function GeneratedAvatar({
  seed,
}: {
  seed: number;
}) {
  return <AvatarSvg {...traitsOf(seed)} />;
});

/**
 * ミニマルな人物（頭と肩）。髪型・髪の色・肌の色・服の色・背景・眼鏡で見分ける。
 * 小さく表示しても見分けられるよう、細部ではなく髪のシルエットと色の組み合わせで個性を出す
 */
export function AvatarSvg(t: AvatarTraits) {
  return (
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
    >
      <rect width="100" height="100" fill={t.background} />
      {/* 小さく表示しても顔が分かるよう、人物を少し大きくして円いっぱいに置く */}
      <g transform="translate(50 62) scale(1.18) translate(-50 -60)">
        {/* 頭の後ろに来る髪（ロング・ポニーテール・おだんご） */}
        <HairBack style={t.hairStyle} color={t.hairColor} />
        {/* 首と肩 */}
        <rect x="43" y="60" width="14" height="18" fill={t.skin} />
        <path
          d="M16 100 C16 83 31 74 50 74 C69 74 84 83 84 100 Z"
          fill={t.clothes}
        />
        <path d="M43 74 L50 83 L57 74 Z" fill={t.skin} />
        {/* 顔 */}
        <circle cx="32.5" cy="49" r="4.2" fill={t.skin} />
        <circle cx="67.5" cy="49" r="4.2" fill={t.skin} />
        <ellipse cx="50" cy="46" rx="17.5" ry="19.5" fill={t.skin} />
        <circle cx="43.5" cy="48.5" r="2.3" fill={INK} />
        <circle cx="56.5" cy="48.5" r="2.3" fill={INK} />
        <path
          d="M45.5 56.5 Q50 60 54.5 56.5"
          fill="none"
          stroke={INK}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <GlassesShape kind={t.glasses} />
        {/* 頭の上の髪 */}
        <HairFront style={t.hairStyle} color={t.hairColor} />
      </g>
    </svg>
  );
}

function HairBack({ style, color }: { style: HairStyle; color: string }) {
  switch (style) {
    case "long":
      return (
        <path
          d="M29 44 C29 27 39 22 50 22 C61 22 71 27 71 44 L74 80 L26 80 Z"
          fill={color}
        />
      );
    case "ponytail":
      return (
        <ellipse
          cx="70"
          cy="50"
          rx="7"
          ry="15"
          transform="rotate(-18 70 50)"
          fill={color}
        />
      );
    case "bun":
      return <circle cx="50" cy="21" r="8.5" fill={color} />;
    default:
      return null;
  }
}

function HairFront({ style, color }: { style: HairStyle; color: string }) {
  switch (style) {
    case "short":
      return (
        <path
          d="M32 47 C29 29 39 24 50 24 C61 24 71 29 68 47 C66 38 60 33.5 50 33.5 C40 33.5 34 38 32 47 Z"
          fill={color}
        />
      );
    case "sidepart":
      return (
        <path
          d="M32 49 C28 30 39 23.5 52 24 C64 24.5 72 32 68 49 C67 41 64 37 59 34 C51 40.5 41 41 32 49 Z"
          fill={color}
        />
      );
    case "bob":
      return (
        <path
          d="M29.5 62 L29.5 44 C29.5 28 39 24.5 50 24.5 C61 24.5 70.5 28 70.5 44 L70.5 62 L64 62 L64.5 41 Q50 37.5 35.5 41 L36 62 Z"
          fill={color}
        />
      );
    case "long":
      return (
        <path
          d="M32.5 46 C33 30 42 26 50 26 C59 26 67 30 67.5 46 C61 37 49 34 32.5 46 Z"
          fill={color}
        />
      );
    case "bun":
    case "ponytail":
      return (
        <path
          d="M32.5 46 C31 30 40 25.5 50 25.5 C60 25.5 69 30 67.5 46 C64 38 58 34 50 34 C42 34 36 38 32.5 46 Z"
          fill={color}
        />
      );
    case "curly":
      return (
        <g fill={color}>
          <circle cx="36" cy="37" r="8" />
          <circle cx="44" cy="29.5" r="8.5" />
          <circle cx="55" cy="29" r="8.5" />
          <circle cx="64" cy="36" r="8" />
          <circle cx="33" cy="45" r="5" />
          <circle cx="67" cy="45" r="5" />
        </g>
      );
    case "spiky":
      return (
        <path
          d="M32 46 L32.5 31 L38 34 L41 23 L46.5 30 L51 20.5 L55 29.5 L61 23.5 L62.5 33 L68 31 L68 46 C63 37 37 37 32 46 Z"
          fill={color}
        />
      );
  }
}

function GlassesShape({ kind }: { kind: AvatarTraits["glasses"] }) {
  if (kind === "none") return null;
  return (
    <g fill="none" stroke={INK} strokeWidth="1.8">
      {kind === "round" ? (
        <>
          <circle cx="43.5" cy="48.5" r="5.2" />
          <circle cx="56.5" cy="48.5" r="5.2" />
        </>
      ) : (
        <>
          <rect x="37.6" y="44.6" width="11.8" height="8" rx="1.6" />
          <rect x="50.6" y="44.6" width="11.8" height="8" rx="1.6" />
        </>
      )}
      <path d="M48.7 48 L51.3 48" />
    </g>
  );
}
