// ログイン画面（1つの入力欄だけでログインする）。参加者画面（パスワード）で使う
import { useState } from "react";
import { GoldButton, NoirShell, TopBar } from "./components";
import { HgtEmblem } from "./Ornament";

type LoginField = { label: string; placeholder: string; submit: string; secret?: boolean };
const PLAYER_FIELD: LoginField = { label: "パスワード", placeholder: "封筒のパスワード（例：maple-river-4821）", submit: "入室する" };

export function LoginScreen({
  error,
  onSubmit,
  busy = false,
  field = PLAYER_FIELD,
}: {
  error: string | null;
  onSubmit: (value: string) => void;
  /** 確認中（ボタンを押せなくする） */
  busy?: boolean;
  field?: LoginField;
}) {
  const [value, setValue] = useState("");
  return (
    <NoirShell top={<TopBar status={null} />}>
      <div className="nr-login">
        <HgtEmblem compact />
        <form
          className="nr-login-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim() && !busy) onSubmit(value.trim());
          }}
        >
          <label className="nr-field">
            <span className="nr-label">{field.label}</span>
            <input
              className="nr-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={field.placeholder}
              autoFocus
              type={field.secret ? "password" : "text"}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
            />
          </label>
          {error && (
            <p className="nr-form-error" role="alert">
              {error}
            </p>
          )}
          <GoldButton type="submit" disabled={!value.trim() || busy}>
            {busy ? "確認しています…" : field.submit}
          </GoldButton>
        </form>
      </div>
    </NoirShell>
  );
}
