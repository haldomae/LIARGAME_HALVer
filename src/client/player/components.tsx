// 参加者画面（ANALOG NOIR）の再利用部品
// 見た目だけを担当する。表示するデータはサーバーから届いたものだけで、判定や計算はしない
import { useEffect, type ReactNode } from "react";
import type { ConnectionStatus } from "../lib/connection";
import { NoiseLayer } from "./NoiseLayer";
import { Corners, HgtLogo, Lotus } from "./Ornament";
import "./noir.css";

/** 2桁の番号（例：3 → "03"） */
export const pad2 = (n: number) => String(n).padStart(2, "0");

/** 全体の枠：ノイズ・角飾り・上部バー・本文・フッター・エラー表示 */
export function NoirShell(props: { top: ReactNode; footer?: ReactNode; toast?: string | null; children: ReactNode }) {
  return (
    <div className="noir">
      <NoiseLayer />
      <div className="nr-frame">
        <Corners />
        {props.top}
        <div className="nr-content">{props.children}</div>
        {props.footer}
      </div>
      <NoirToast message={props.toast ?? null} />
    </div>
  );
}

/** 上部バー：ロゴ・接続状態・音声の切り替え */
export function TopBar({ status, sound }: { status: ConnectionStatus | null; sound?: { on: boolean; toggle: () => void } }) {
  return (
    <div className="nr-topbar">
      <HgtLogo />
      <div className="nr-topbar-side">
        {status && <ConnectionIndicator status={status} />}
        {sound && <SoundToggle on={sound.on} toggle={sound.toggle} />}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<ConnectionStatus, string> = { open: "接続済み", connecting: "接続中", reconnecting: "再接続中" };

export function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  return (
    <div className={`nr-signal is-${status}`} role="status">
      <span className="nr-dot" />
      <span>{STATUS_LABEL[status]}</span>
    </div>
  );
}

/** 音声のオン・オフ（初期状態はオフ） */
export function SoundToggle({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <button type="button" className={`nr-sound ${on ? "is-on" : ""}`} aria-pressed={on} aria-label={on ? "音声をオフにする" : "音声をオンにする"} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
        {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M17.8 6.6a7.6 7.6 0 0 1 0 10.8" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
      <span>{on ? "音声オン" : "音声オフ"}</span>
    </button>
  );
}

/** 参加者名・ID・敗退表示 */
export function ParticipantStrip({ name, id, eliminated }: { name: string; id: string; eliminated: boolean }) {
  return (
    <div className="nr-participant">
      <div>
        <p className="nr-label">参加者</p>
        <p className="nr-participant-name">{name}</p>
      </div>
      <div className="nr-participant-side">
        {eliminated && <EliminatedTag />}
        <span className="nr-participant-id">ID {id}</span>
      </div>
    </div>
  );
}

export function EliminatedTag() {
  return <span className="nr-elim-tag">敗退</span>;
}

/** 画面の見出し（和文見出し＋ターン番号） */
export function ScreenTitle(props: { title: string; turn?: number; totalTurns?: number; aside?: ReactNode }) {
  return (
    <div className="nr-title">
      <div>
        <h1 className="nr-title-main">{props.title}</h1>
        {props.aside}
      </div>
      {props.turn !== undefined && props.turn > 0 && (
        <div className="nr-turn">
          <span className="nr-turn-label">ターン</span>
          <span className="nr-turn-no">{pad2(props.turn)}</span>
          {!!props.totalTurns && <span className="nr-turn-total">/ {pad2(props.totalTurns)}</span>}
        </div>
      )}
    </div>
  );
}

/** 状態の行（●投票受付中 …… 右側に補足） */
export function StatusRow({ label, right, live = false }: { label: string; right?: ReactNode; live?: boolean }) {
  return (
    <div className="nr-status-row">
      <span className={`nr-status-label ${live ? "is-live" : ""}`}>
        <span className="nr-dot" />
        {label}
      </span>
      {right && <span className="nr-status-right">{right}</span>}
    </div>
  );
}

/** 細い罫線と角飾りの枠（質問カードなど） */
export function FramedCard({ label, children, ornament = true }: { label?: string; children: ReactNode; ornament?: boolean }) {
  return (
    <div className="nr-card">
      <Corners />
      {ornament && <Lotus className="nr-card-lotus" />}
      {label && <p className="nr-card-label">{label}</p>}
      <div className="nr-card-body">{children}</div>
    </div>
  );
}

/** YES / NO などの大きな選択ボタン */
export function ChoiceButton(props: { en: string; ja: string; selected: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`nr-choice ${props.selected ? "is-selected" : ""}`} aria-pressed={props.selected} disabled={props.disabled} onClick={props.onClick}>
      {props.selected && (
        <span className="nr-choice-check" aria-hidden="true">
          ✓
        </span>
      )}
      <span className="nr-choice-en">{props.en}</span>
      <span className="nr-choice-ja">{props.ja}</span>
    </button>
  );
}

export function GoldButton(props: { children: ReactNode; type?: "button" | "submit"; disabled?: boolean; onClick?: () => void }) {
  return (
    <button type={props.type ?? "button"} className="nr-gold-btn" disabled={props.disabled} onClick={props.onClick}>
      {props.children}
    </button>
  );
}

/** 案内（準備中・締切など） */
export function Notice({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="nr-notice">
      <span className="nr-await-tick" aria-hidden="true" />
      <p className="nr-notice-ja">{title}</p>
      {sub && <p className="nr-text nr-dim">{sub}</p>}
    </div>
  );
}

/** 勝ち・負けなどの結果の帯 */
export function Banner({ tone, title, sub }: { tone: "win" | "lose" | "neutral"; title: string; sub?: string }) {
  return (
    <div className={`nr-banner is-${tone}`} role="status">
      <span className="nr-banner-ja">{title}</span>
      {sub && <span className="nr-banner-sub">{sub}</span>}
    </div>
  );
}

/** 下部ナビ：メダル確認・ルール確認・ログアウト */
export function FooterNav(props: { onMedals: () => void; onRules: () => void; onLogout: () => void }) {
  return (
    <div className="nr-footer">
      <div className="nr-footer-nav">
        <button type="button" className="nr-footer-btn" onClick={props.onMedals}>
          メダル確認
        </button>
        <span className="nr-footer-divider" aria-hidden="true" />
        <button type="button" className="nr-footer-btn" onClick={props.onRules}>
          ルール確認
        </button>
      </div>
      <button type="button" className="nr-logout" onClick={props.onLogout}>
        ログアウト
      </button>
    </div>
  );
}

/** 画面の中央に出すモーダル。背景のタップ・右上の×・下の「閉じる」・Esc キーで閉じる。長い内容は中でスクロールする */
export function NoirModal(props: { title: string; onClose: () => void; children: ReactNode }) {
  const { onClose } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // 開いている間は背面をスクロールさせない
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="nr-modal-root">
      <div className="nr-modal-backdrop" onClick={onClose} />
      <div className="nr-modal" role="dialog" aria-modal="true" aria-label={props.title}>
        <Corners />
        <button type="button" className="nr-modal-x" aria-label="閉じる" onClick={onClose}>
          ×
        </button>
        <h2 className="nr-modal-title">{props.title}</h2>
        <div className="nr-modal-body">{props.children}</div>
        <button type="button" className="nr-modal-close" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  );
}

/** エラー表示（サーバーからの日本語メッセージ。数秒で消える） */
export function NoirToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="nr-toast" role="alert">
      {message}
    </div>
  );
}
