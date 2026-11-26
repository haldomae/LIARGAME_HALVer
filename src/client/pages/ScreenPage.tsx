// 投影用画面（デバッグ用）。プロジェクターに映す想定
import { useState } from "react";
import { RULES } from "../../shared/rules";
import type { ScreenView } from "../../shared/views";
import { SingleInputLogin, StatusBadge } from "../components/Common";
import { useGameConnection } from "../lib/connection";
import { load, save } from "../lib/storage";

const KEY_KEY = "liargame.adminKey";

export function ScreenPage() {
  const [key, setKey] = useState<string | null>(() => load(KEY_KEY));
  const conn = useGameConnection<ScreenView>(key ? { role: "screen", key } : null);
  if (!key || conn.rejected) {
    return <SingleInputLogin title="投影用画面" label="管理キー" error={conn.rejected ? "管理キーが違います" : null} onSubmit={(k) => (save(KEY_KEY, k), setKey(k))} />;
  }
  const view = conn.view;
  if (!view) return <p>読み込み中…</p>;
  const game = view.game;
  return (
    <main style={{ fontSize: 24 }}>
      <p style={{ textAlign: "right" }}>
        <StatusBadge status={conn.status} />
      </p>
      <h1>{RULES[view.screen].title}</h1>
      {game.screen === "game2" && (
        <div className="grid2">
          {game.groups.map((g) => (
            <section key={g.no}>
              <h2>
                {g.name}
                {game.winner === g.no && " 🏆"}
              </h2>
              <p>所持金：{g.cash}</p>
              <p>密輸額：{g.smuggled}</p>
            </section>
          ))}
        </div>
      )}
      {(game.screen === "game1" || game.screen === "game3") && <p className="muted">未実装（phase: {game.phase}）</p>}
      {game.screen === "waiting" && (
        <section>
          <h2>有効メダル ランキング</h2>
          <ol>
            {view.medalRanking.map((r) => (
              <li key={r.userId}>
                {r.name}：{r.validCount} 枚
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
