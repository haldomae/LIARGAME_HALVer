// 管理画面の共通部品（ボタン・カード・参加者の検索など）
// ・通常の確認ダイアログは使わない。影響の大きい操作は「1回目で内容を表示 → 2回目で確定」にする（ArmButton）
// ・送信中はボタンを押せなくし（二重送信の防止）、結果（完了・失敗）をボタンの横に出す
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Command } from "../../shared/commands";
import type { AdminUserRow, AdminView } from "../../shared/views";

export type SendResult = string | null;
export type Send = (command: Command, options?: { quiet?: boolean }) => Promise<SendResult>;

export type PageId = "game1" | "game2" | "game3" | "final" | "trade" | "people" | "settings" | "history" | "backup";

export interface AdminContext {
  view: AdminView;
  send: Send;
  adminKey: string;
  operator: string;
  clockOffset: number;
  go: (page: PageId) => void;
}

const Ctx = createContext<AdminContext | null>(null);
export const AdminProvider = Ctx.Provider;
export function useAdmin(): AdminContext {
  const c = useContext(Ctx);
  if (!c) throw new Error("AdminProvider の外では使えません");
  return c;
}

/** 複数のコマンドを順に送る。1つでも失敗したら、そこで止めて理由を返す */
export async function sendAll(send: Send, commands: Command[]): Promise<SendResult> {
  for (const c of commands) {
    const r = await send(c, { quiet: true });
    if (r) return r;
  }
  return null;
}

type Variant = "primary" | "danger" | "default" | "ghost";

/** 結果の表示（成功は数秒で消える） */
function useResult() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!result?.ok) return;
    const t = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(t);
  }, [result]);
  return [result, setResult] as const;
}

/**
 * 操作ボタン。押すと run を実行し、終わるまで押せなくする。結果を横に出す
 * run は null（成功）か、エラーの文章を返す
 */
export function ActionButton(props: {
  run: () => Promise<SendResult>;
  children: ReactNode;
  variant?: Variant;
  disabled?: boolean;
  /** 押せない理由（ボタンの下に出す） */
  reason?: string | null;
  doneText?: string;
  size?: "lg" | "md" | "sm";
  className?: string;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useResult();
  const click = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const r = await props.run();
    setBusy(false);
    if (r) setResult({ ok: false, text: r });
    else {
      setResult({ ok: true, text: props.doneText ?? "反映しました" });
      props.onDone?.();
    }
  };
  const disabled = props.disabled || !!props.reason;
  return (
    <span className={`act ${props.className ?? ""}`}>
      <button type="button" className={`btn btn-${props.variant ?? "default"} btn-${props.size ?? "md"}`} disabled={disabled || busy} onClick={click}>
        {busy ? "処理中…" : props.children}
      </button>
      {props.reason && <span className="act-reason">{props.reason}</span>}
      {result && <span className={`act-result ${result.ok ? "is-ok" : "is-ng"}`}>{result.ok ? `✓ ${result.text}` : result.text}</span>}
    </span>
  );
}

/** コマンドを1つ送るボタン */
export function CommandButton(props: Omit<Parameters<typeof ActionButton>[0], "run"> & { command: Command | (() => Command) }) {
  const { send } = useAdmin();
  return <ActionButton {...props} run={() => send(typeof props.command === "function" ? props.command() : props.command, { quiet: true })} />;
}

/**
 * 2段階で確定するボタン（確認ダイアログの代わり）。
 * 1回目：確認の内容（confirm）を画面内に出し、ボタンが「確定」に変わる。2回目で実行。数秒たつか「やめる」で戻る
 */
export function ArmButton(props: {
  run: () => Promise<SendResult>;
  children: ReactNode;
  /** 確定の前に出す内容（何が起きるか） */
  confirm: ReactNode;
  confirmLabel?: string;
  variant?: Variant;
  disabled?: boolean;
  reason?: string | null;
  doneText?: string;
  size?: "lg" | "md" | "sm";
  onDone?: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useResult();
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 8000);
    return () => clearTimeout(t);
  }, [armed]);
  const disabled = props.disabled || !!props.reason;
  useEffect(() => {
    if (disabled) setArmed(false);
  }, [disabled]);
  const fire = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const r = await props.run();
    setBusy(false);
    setArmed(false);
    if (r) setResult({ ok: false, text: r });
    else {
      setResult({ ok: true, text: props.doneText ?? "反映しました" });
      props.onDone?.();
    }
  };
  const size = props.size ?? "md";
  return (
    <span className={`act arm ${armed ? "is-armed" : ""}`}>
      {!armed ? (
        <button type="button" className={`btn btn-${props.variant ?? "default"} btn-${size}`} disabled={disabled || busy} onClick={() => (setResult(null), setArmed(true))}>
          {props.children}
        </button>
      ) : (
        <span className="arm-box" role="group">
          <span className="arm-text">{props.confirm}</span>
          <span className="arm-buttons">
            <button type="button" className={`btn btn-${props.variant === "danger" ? "danger" : "primary"} btn-${size}`} disabled={busy} onClick={fire} autoFocus>
              {busy ? "処理中…" : (props.confirmLabel ?? "確定する")}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setArmed(false)}>
              やめる
            </button>
          </span>
        </span>
      )}
      {props.reason && !armed && <span className="act-reason">{props.reason}</span>}
      {result && <span className={`act-result ${result.ok ? "is-ok" : "is-ng"}`}>{result.ok ? `✓ ${result.text}` : result.text}</span>}
    </span>
  );
}

/** コマンドを1つ送る2段階ボタン */
export function ArmCommand(props: Omit<Parameters<typeof ArmButton>[0], "run"> & { command: Command | (() => Command) }) {
  const { send } = useAdmin();
  return <ArmButton {...props} run={() => send(typeof props.command === "function" ? props.command() : props.command, { quiet: true })} />;
}

export function Card(props: { title?: ReactNode; actions?: ReactNode; children: ReactNode; tone?: "plain" | "focus" | "warn" | "danger"; className?: string }) {
  return (
    <section className={`card card-${props.tone ?? "plain"} ${props.className ?? ""}`}>
      {(props.title || props.actions) && (
        <header className="card-head">
          {props.title && <h2 className="card-title">{props.title}</h2>}
          {props.actions && <div className="card-actions">{props.actions}</div>}
        </header>
      )}
      <div className="card-body">{props.children}</div>
    </section>
  );
}

/** 必要なときだけ開く領域（設定・例外操作・履歴など） */
export function Fold(props: { title: ReactNode; hint?: ReactNode; children: ReactNode; tone?: "plain" | "warn"; defaultOpen?: boolean; id?: string }) {
  const key = props.id ? `liargame.admin.fold.${props.id}` : null;
  const [open, setOpen] = useState(() => {
    if (!key) return !!props.defaultOpen;
    try {
      const v = localStorage.getItem(key);
      return v === null ? !!props.defaultOpen : v === "1";
    } catch {
      return !!props.defaultOpen;
    }
  });
  return (
    <details
      className={`fold fold-${props.tone ?? "plain"}`}
      open={open}
      onToggle={(e) => {
        const o = (e.target as HTMLDetailsElement).open;
        setOpen(o);
        if (key) {
          try {
            localStorage.setItem(key, o ? "1" : "0");
          } catch {
            // 保存できなくても動く
          }
        }
      }}
    >
      <summary>
        <span className="fold-title">{props.title}</span>
        {props.hint && <span className="fold-hint">{props.hint}</span>}
      </summary>
      {open && <div className="fold-body">{props.children}</div>}
    </details>
  );
}

export function Badge(props: { tone?: "ok" | "warn" | "danger" | "info" | "muted" | "navy"; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${props.tone ?? "muted"}`} title={props.title}>
      {props.children}
    </span>
  );
}

export function Stat(props: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: "plain" | "ok" | "warn" | "danger" }) {
  return (
    <div className={`stat stat-${props.tone ?? "plain"}`}>
      <div className="stat-label">{props.label}</div>
      <div className="stat-value">{props.value}</div>
      {props.sub && <div className="stat-sub">{props.sub}</div>}
    </div>
  );
}

/** 入力欄の見出しつきの枠 */
export function Field(props: { label: ReactNode; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field ${props.wide ? "field-wide" : ""}`}>
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

/** 整数の入力欄（文字列で持ち、空や不正な値は null） */
export function useIntInput(initial: number) {
  const [text, setText] = useState(String(initial));
  const value = /^-?\d+$/.test(text.trim()) ? Number(text.trim()) : null;
  return { text, setText, value };
}

/** 変更内容の一覧（反映前の確認用） */
export function ChangeList({ items }: { items: { label: string; from: ReactNode; to: ReactNode }[] }) {
  if (items.length === 0) return <p className="muted small">変更はありません</p>;
  return (
    <ul className="changes">
      {items.map((c) => (
        <li key={c.label}>
          <span className="changes-label">{c.label}</span>
          <span className="changes-from">{c.from}</span>
          <span className="changes-arrow">→</span>
          <b className="changes-to">{c.to}</b>
        </li>
      ))}
    </ul>
  );
}

/**
 * 参加者を名前（またはID）で検索して選ぶ欄
 * 入力すると候補が出る。↑↓で選び Enter で決定。選んだ後は名前を表示し、×で選び直す
 */
export function UserPicker(props: {
  users: AdminUserRow[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  exclude?: string[];
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const selected = props.users.find((u) => u.id === props.value);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    const ex = new Set(props.exclude ?? []);
    return props.users.filter((u) => !ex.has(u.id) && (!k || u.name.toLowerCase().includes(k) || u.id.toLowerCase().includes(k))).slice(0, 8);
  }, [q, props.users, props.exclude]);
  const choose = (id: string) => {
    props.onChange(id);
    setQ("");
    setOpen(false);
  };
  if (selected) {
    return (
      <span className="picker picker-chosen">
        <span className="picker-name">
          {selected.name}
          <span className="picker-id">{selected.id}</span>
          {selected.status === "eliminated" && <Badge tone="muted">敗退</Badge>}
          {selected.left && <Badge tone="warn">退室</Badge>}
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => props.onChange("")} aria-label="選び直す">
          ×
        </button>
      </span>
    );
  }
  return (
    <span className="picker">
      <input
        ref={props.inputRef}
        className="input"
        value={q}
        autoFocus={props.autoFocus}
        placeholder={props.placeholder ?? "名前で検索"}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQ(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setCursor((c) => Math.min(c + 1, list.length - 1));
          else if (e.key === "ArrowUp") setCursor((c) => Math.max(c - 1, 0));
          else if (e.key === "Enter" && list[cursor]) {
            e.preventDefault();
            choose(list[cursor]!.id);
          }
        }}
      />
      {open && list.length > 0 && (
        <ul className="picker-list" role="listbox">
          {list.map((u, i) => (
            <li
              key={u.id}
              role="option"
              aria-selected={i === cursor}
              className={i === cursor ? "is-cursor" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(u.id);
              }}
            >
              <span>{u.name}</span>
              <span className="picker-id">{u.id}</span>
              {u.status === "eliminated" && <Badge tone="muted">敗退</Badge>}
              {u.left && <Badge tone="warn">退室</Badge>}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** 名前（IDから） */
export function useNameOf() {
  const { view } = useAdmin();
  const map = useMemo(() => new Map(view.users.map((u) => [u.id, u.name])), [view.users]);
  return (id: string | null | undefined) => (id ? (map.get(id) ?? id) : "-");
}

/** 一定時間だけ値を覚えておく（成功メッセージなど） */
export function useFlash(ms = 4000) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = (t: string) => {
    setText(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(null), ms);
  };
  return [text, show] as const;
}

/** フェーズの表示名 */
export const PHASE_LABELS: Record<string, string> = {
  setup: "準備中",
  question: "質問入力",
  voting: "投票中",
  closed: "締切",
  result: "結果発表",
  playing: "進行中",
  finished: "終了",
};
export const phaseLabel = (p: string) => PHASE_LABELS[p] ?? p;
