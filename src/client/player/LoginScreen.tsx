// 参加者のログイン画面（IDだけでログインする）
import { useState } from "react";
import { GoldButton, NoirShell, TopBar } from "./components";
import { HgtEmblem } from "./Ornament";

export function LoginScreen({ error, onSubmit }: { error: string | null; onSubmit: (id: string) => void }) {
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
            <span className="nr-label">参加者ID</span>
            <input
              className="nr-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="運営から受け取ったIDを入力"
              autoFocus
              autoComplete="username"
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
            入室する
          </GoldButton>
        </form>
      </div>
    </NoirShell>
  );
}
