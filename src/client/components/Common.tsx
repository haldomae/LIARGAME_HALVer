import { useState } from "react";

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
