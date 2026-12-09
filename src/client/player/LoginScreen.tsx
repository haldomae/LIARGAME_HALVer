// ログイン画面（1つの入力欄だけでログインする）。参加者画面（参加者ID）と投影用画面（管理キー）で使う
import { useState } from "react";
import { GoldButton, NoirShell, TopBar } from "./components";
import { HgtEmblem } from "./Ornament";

type LoginField = { label: string; placeholder: string; submit: string; secret?: boolean };
const PLAYER_FIELD: LoginField = { label: "参加者ID", placeholder: "運営から受け取ったIDを入力", submit: "入室する" };

export function LoginScreen({ error, onSubmit, field = PLAYER_FIELD }: { error: string | null; onSubmit: (id: string) => void; field?: LoginField }) {
  const [value, setValue] = useState("");
  return (
    <NoirShell top={<TopBar status={null} />}>
      <div className="nr-login">
        <HgtEmblem compact />
        <form
          className="nr-login-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) onSubmit(value.trim());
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
              autoComplete={field.secret ? "off" : "username"}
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
          <GoldButton type="submit" disabled={!value.trim()}>
            {field.submit}
          </GoldButton>
        </form>
      </div>
    </NoirShell>
  );
}
