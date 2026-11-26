import { useState, type ReactNode } from "react";
import type { ConnectionStatus } from "../lib/connection";

export function StatusBadge({ status }: { status: ConnectionStatus }) {
  const label = { connecting: "接続中", open: "接続済み", reconnecting: "再接続中" }[status];
  return <span className={`status ${status === "open" ? "open" : ""}`}>{label}</span>;
}

export function ErrorToast({ message }: { message: string | null }) {
  return message ? <div className="error">{message}</div> : null;
}

/** 1つの入力欄とボタンだけのログインフォーム */
export function SingleInputLogin(props: { title: string; label: string; error?: string | null; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <main>
      <section>
        <h2>{props.title}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) props.onSubmit(value.trim());
          }}
        >
          <input placeholder={props.label} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <button type="submit">ログイン</button>
        </form>
        {props.error && <p style={{ color: "#c33" }}>{props.error}</p>}
      </section>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
