// プロフィール画像。管理者が設定した画像があればそれを、なければ番号から自動生成したアバター（SVG）を表示する
// 円形に切り抜いて表示する。外部の画像生成サービスは使わない
import { memo, useState, type CSSProperties, type ReactNode } from "react";
import type { AvatarRef } from "../../shared/types";
import { FUR, INK, LIGHT, PINK, traitsOf, type Accessory, type Animal } from "./traits";
import "./avatar.css";

/** プロフィール画像の取得先 */
export const photoUrl = (photo: string) => `/avatar/${photo}`;

export const Avatar = memo(function Avatar(props: { avatar: AvatarRef; size?: number | string; className?: string; style?: CSSProperties }) {
  const { avatar } = props;
  // 画像が取得できなかったとき（削除済みなど）は、自動生成のアバターに切り替える
  const [broken, setBroken] = useState<string | null>(null);
  const photo = avatar.photo && avatar.photo !== broken ? avatar.photo : null;
  const style = props.size !== undefined ? { width: props.size, height: props.size, ...props.style } : props.style;
  return (
    <span className={`hgt-av ${props.className ?? ""}`} style={style} aria-hidden="true">
      {photo ? (
        <img src={photoUrl(photo)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(photo)} />
      ) : (
        <GeneratedAvatar seed={avatar.seed} />
      )}
    </span>
  );
});

export const GeneratedAvatar = memo(function GeneratedAvatar({ seed }: { seed: number }) {
  const t = traitsOf(seed);
  return <AvatarSvg animal={t.animal} accessory={t.accessory} background={t.background} />;
});

/** 顔の位置（アクセサリーを合わせるための目安） */
interface Anchor {
  /** 目の高さ */
  eyeY: number;
  /** 目の左右の間隔の半分 */
  eyeDx: number;
  /** 頭のてっぺん（帽子のつば） */
  top: number;
  /** あご（蝶ネクタイ） */
  chin: number;
}

const ANCHORS: Record<Animal, Anchor> = {
  fox: { eyeY: 57, eyeDx: 12, top: 34, chin: 88 },
  cat: { eyeY: 57, eyeDx: 11, top: 37, chin: 86 },
  rabbit: { eyeY: 61, eyeDx: 10, top: 42, chin: 88 },
  owl: { eyeY: 56, eyeDx: 11, top: 33, chin: 89 },
  wolf: { eyeY: 55, eyeDx: 11, top: 32, chin: 90 },
  bear: { eyeY: 56, eyeDx: 11, top: 34, chin: 88 },
  raccoon: { eyeY: 56, eyeDx: 12, top: 37, chin: 85 },
  mouse: { eyeY: 59, eyeDx: 9, top: 40, chin: 86 },
};

export function AvatarSvg({ animal, accessory, background }: { animal: Animal; accessory: Accessory; background: string }) {
  const a = ANCHORS[animal];
  return (
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" focusable="false">
      <rect width="100" height="100" fill={background} />
      {/* 帽子の後ろに来る耳は、顔の中で描く */}
      <Face animal={animal} anchor={a} bg={background} />
      <AccessoryShape accessory={accessory} anchor={a} bg={background} />
    </svg>
  );
}

const Eyes = ({ a, r = 3.6, ry }: { a: Anchor; r?: number; ry?: number }) => (
  <>
    <ellipse cx={50 - a.eyeDx} cy={a.eyeY} rx={r} ry={ry ?? r} fill={INK} />
    <ellipse cx={50 + a.eyeDx} cy={a.eyeY} rx={r} ry={ry ?? r} fill={INK} />
  </>
);

/** 左右対称の図形（左側だけ書き、右側は反転） */
const Mirror = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <g transform="translate(100 0) scale(-1 1)">{children}</g>
  </>
);

function Face({ animal, anchor: a }: { animal: Animal; anchor: Anchor; bg: string }) {
  const fur = FUR[animal];
  switch (animal) {
    case "fox":
      return (
        <>
          <Mirror>
            <path d="M21 54 L25 14 L48 36 Z" fill={fur} />
            <path d="M27 44 L29 25 L40 36 Z" fill={INK} />
          </Mirror>
          <path d="M18 54 C18 38 32 31 50 31 C68 31 82 38 82 54 C82 68 68 82 50 90 C32 82 18 68 18 54 Z" fill={fur} />
          <path d="M24 64 C34 64 44 68 50 74 C56 68 66 64 76 64 C72 76 62 86 50 90 C38 86 28 76 24 64 Z" fill={LIGHT} />
          <Eyes a={a} r={3.4} ry={4.4} />
          <ellipse cx="50" cy="76" rx="4.6" ry="3.4" fill={INK} />
        </>
      );
    case "cat":
      return (
        <>
          <Mirror>
            <path d="M22 52 L24 16 L47 34 Z" fill={fur} />
            <path d="M28 42 L29 26 L39 34 Z" fill={LIGHT} />
          </Mirror>
          <ellipse cx="50" cy="61" rx="30" ry="26" fill={fur} />
          <circle cx="44" cy="72" r="7" fill={LIGHT} />
          <circle cx="56" cy="72" r="7" fill={LIGHT} />
          <Eyes a={a} r={3.4} ry={5} />
          <path d="M45.5 66 L54.5 66 L50 71 Z" fill={INK} />
        </>
      );
    case "rabbit":
      return (
        <>
          <Mirror>
            <ellipse cx="38" cy="26" rx="8.5" ry="22" transform="rotate(-10 38 26)" fill={fur} />
            <ellipse cx="38" cy="27" rx="4.2" ry="15" transform="rotate(-10 38 27)" fill={PINK} />
          </Mirror>
          <ellipse cx="50" cy="66" rx="28" ry="24" fill={fur} />
          <Eyes a={a} r={3.6} />
          <path d="M46 69 L54 69 L50 74 Z" fill={PINK} />
          <path d="M50 74 L50 78 M44.5 77 Q47 81 50 78 Q53 81 55.5 77" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "owl":
      return (
        <>
          <Mirror>
            <path d="M22 44 L19 16 L42 32 Z" fill={fur} />
          </Mirror>
          <ellipse cx="50" cy="61" rx="31" ry="29" fill={fur} />
          <circle cx={50 - a.eyeDx} cy={a.eyeY} r="11.5" fill={LIGHT} />
          <circle cx={50 + a.eyeDx} cy={a.eyeY} r="11.5" fill={LIGHT} />
          <Eyes a={a} r={5} />
          <path d="M45 65 L55 65 L50 75 Z" fill={INK} />
          <path d="M36 80 Q50 74 64 80 Q50 86 36 80 Z" fill={LIGHT} />
        </>
      );
    case "wolf":
      return (
        <>
          <Mirror>
            <path d="M22 50 L24 8 L47 32 Z" fill={fur} />
            <path d="M28 40 L29 20 L40 32 Z" fill={INK} />
          </Mirror>
          <path d="M18 52 C18 36 32 30 50 30 C68 30 82 36 82 52 C82 66 70 78 50 92 C30 78 18 66 18 52 Z" fill={fur} />
          <path d="M38 62 Q50 57 62 62 L59 84 Q50 92 41 84 Z" fill={LIGHT} />
          <path d={`M${50 - a.eyeDx - 5} ${a.eyeY - 5} L${50 - a.eyeDx + 4} ${a.eyeY - 2}`} stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <path d={`M${50 + a.eyeDx + 5} ${a.eyeY - 5} L${50 + a.eyeDx - 4} ${a.eyeY - 2}`} stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <Eyes a={a} r={3.4} />
          <ellipse cx="50" cy="66" rx="5.4" ry="3.8" fill={INK} />
        </>
      );
    case "bear":
      return (
        <>
          <Mirror>
            <circle cx="27" cy="36" r="11" fill={fur} />
            <circle cx="27" cy="36" r="5.5" fill={LIGHT} />
          </Mirror>
          <circle cx="50" cy="61" r="29" fill={fur} />
          <ellipse cx="50" cy="72" rx="13" ry="10" fill={LIGHT} />
          <Eyes a={a} r={3.6} />
          <ellipse cx="50" cy="67.5" rx="5.4" ry="3.8" fill={INK} />
        </>
      );
    case "raccoon":
      return (
        <>
          <Mirror>
            <path d="M22 50 L27 20 L45 34 Z" fill={fur} />
            <path d="M28 42 L30 27 L39 34 Z" fill={INK} />
          </Mirror>
          <ellipse cx="50" cy="61" rx="31" ry="25" fill={fur} />
          <path d="M19 57 Q34 44 50 54 Q66 44 81 57 Q68 68 50 62 Q32 68 19 57 Z" fill={INK} />
          <rect x="47" y="38" width="6" height="16" rx="3" fill={INK} />
          <ellipse cx="50" cy="73" rx="10" ry="8" fill={LIGHT} />
          <circle cx={50 - a.eyeDx} cy={a.eyeY} r="4" fill={LIGHT} />
          <circle cx={50 + a.eyeDx} cy={a.eyeY} r="4" fill={LIGHT} />
          <Eyes a={a} r={2} />
          <ellipse cx="50" cy="69" rx="4" ry="2.8" fill={INK} />
        </>
      );
    case "mouse":
      return (
        <>
          <Mirror>
            <circle cx="27" cy="40" r="15" fill={fur} />
            <circle cx="27" cy="40" r="8.5" fill={LIGHT} />
          </Mirror>
          <ellipse cx="50" cy="64" rx="25" ry="24" fill={fur} />
          <Eyes a={a} r={3.2} />
          <circle cx="50" cy="73" r="4" fill={INK} />
          <path d="M41 78 Q50 84 59 78" stroke={LIGHT} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </>
      );
  }
}

function AccessoryShape({ accessory, anchor: a }: { accessory: Accessory; anchor: Anchor; bg: string }) {
  const eyeL = 50 - a.eyeDx;
  const eyeR = 50 + a.eyeDx;
  switch (accessory) {
    case "tophat":
      // つばが頭のてっぺんに来るように置く
      return (
        <g transform={`translate(0 ${a.top + 3})`}>
          <path d="M34 0 L35 -27 Q50 -30 65 -27 L66 0 Z" fill={INK} />
          <rect x="34.5" y="-9" width="31" height="5.5" fill={LIGHT} />
          <rect x="22" y="-2.5" width="56" height="6" rx="3" fill={INK} />
        </g>
      );
    case "fedora":
      return (
        <g transform={`translate(0 ${a.top + 3})`}>
          <path d="M31 0 Q29 -22 42 -23 Q50 -17 58 -23 Q71 -22 69 0 Z" fill={INK} />
          <rect x="30.5" y="-7.5" width="39" height="5" fill={LIGHT} />
          <path d="M16 1 Q50 -7 84 1 Q50 9 16 1 Z" fill={INK} />
        </g>
      );
    case "mask":
      // 目の部分だけ開いた仮面
      return (
        <g transform={`translate(0 ${a.eyeY})`}>
          <path d={`M${eyeL - 15} -3 Q${eyeL} -12 50 -4 Q${eyeR} -12 ${eyeR + 15} -3 Q${eyeR + 12} 9 ${eyeR} 8 Q54 7 50 3 Q46 7 ${eyeL} 8 Q${eyeL - 12} 9 ${eyeL - 15} -3 Z`} fill={INK} />
          <ellipse cx={eyeL} cy="0" rx="5" ry="3.6" fill={LIGHT} />
          <ellipse cx={eyeR} cy="0" rx="5" ry="3.6" fill={LIGHT} />
          <circle cx={eyeL} cy="0" r="2.2" fill={INK} />
          <circle cx={eyeR} cy="0" r="2.2" fill={INK} />
        </g>
      );
    case "shades":
      return (
        <g transform={`translate(0 ${a.eyeY})`}>
          <rect x={eyeL - 9.5} y="-6" width="19" height="12" rx="4.5" fill={INK} />
          <rect x={eyeR - 9.5} y="-6" width="19" height="12" rx="4.5" fill={INK} />
          <rect x={eyeL + 8} y="-4.5" width={eyeR - eyeL - 16} height="3" fill={INK} />
          <rect x={eyeL - 6} y="-3.5" width="5" height="2.2" rx="1.1" fill={LIGHT} />
          <rect x={eyeR - 6} y="-3.5" width="5" height="2.2" rx="1.1" fill={LIGHT} />
        </g>
      );
    case "glasses":
      return (
        <g transform={`translate(0 ${a.eyeY})`} fill="none" stroke={INK} strokeWidth="3.6">
          <circle cx={eyeL} cy="0" r="8.5" />
          <circle cx={eyeR} cy="0" r="8.5" />
          <path d={`M${eyeL + 8.5} -1 Q50 -5 ${eyeR - 8.5} -1`} />
        </g>
      );
    case "bowtie":
      return (
        <g transform={`translate(0 ${a.chin})`}>
          <path d="M50 0 L36 -7.5 L36 7.5 Z" fill={INK} />
          <path d="M50 0 L64 -7.5 L64 7.5 Z" fill={INK} />
          <rect x="45.5" y="-4.5" width="9" height="9" rx="2.5" fill={LIGHT} />
        </g>
      );
    case "monocle":
      return (
        <g transform={`translate(0 ${a.eyeY})`}>
          <circle cx={eyeR} cy="0" r="9" fill="none" stroke={INK} strokeWidth="3.6" />
          <path d={`M${eyeR + 6} 7 Q${eyeR + 14} 20 ${eyeR + 6} 32`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      );
    case "visor":
      // カジノのディーラーがかぶるサンバイザー
      return (
        <g transform={`translate(0 ${a.top + 4})`}>
          <path d="M18 3 Q50 -10 82 3 L82 9 Q50 -4 18 9 Z" fill={INK} />
          <path d="M22 8 Q50 -3 78 8 L72 20 Q50 11 28 20 Z" fill={INK} />
          <path d="M27 13 Q50 4 73 13" fill="none" stroke={LIGHT} strokeWidth="2.6" />
        </g>
      );
  }
}
