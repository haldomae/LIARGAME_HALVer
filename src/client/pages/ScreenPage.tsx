// 投影用画面（デバッグ用）。プロジェクターに映す想定
import { useState } from "react";
import type { ScreenView } from "../../shared/views";
import { SingleInputLogin, StatusBadge } from "../components/Common";
import { Game2Board } from "../components/Game2Board";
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
      <h1>{view.rule.title}</h1>
      {game.screen === "game2" && <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} />}
      {game.screen === "game1" && (
        <>
          <p>
            ターン{game.turn}（{game.phase}）
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            {game.rooms.map((room) => (
              <section key={room.no}>
                <h2>{room.name}</h2>
                {room.progress && (
                  <p className="muted">
                    投票済み {room.progress.voted} / {room.progress.total}
                  </p>
                )}
                <ol>
                  {room.ranking.map((r) => (
                    <li key={r.id}>
                      {r.name}：{r.total} 票{r.winner && " 🏆"}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </>
      )}
      {game.screen === "game3" && (
        <section style={{ textAlign: "center" }}>
          <p>
            ターン{game.turn}
            {game.totalTurns ? ` / ${game.totalTurns}` : ""}　オーナー：{game.ownerName ?? "未定"}
          </p>
          {game.question ? <p style={{ fontSize: 48, fontWeight: "bold" }}>Q. {game.question}</p> : <p className="big">質問を準備中…</p>}
          {game.progress && (
            <p className="big">
              {game.phase === "closed" ? "投票完了" : "投票中"}：{game.progress.answered} / {game.progress.total} 人
            </p>
          )}
          {game.result && (
            <>
              <p style={{ fontSize: 56, fontWeight: "bold" }}>
                Yes {game.result.yes} ― No {game.result.no}
              </p>
              <p className="big">
                {game.result.majority === null ? "同数のため無効" : `少数派は ${game.result.majority === "yes" ? "No" : "Yes"}！`}
              </p>
              {game.result.eliminatedNames.length > 0 && <p>敗退：{game.result.eliminatedNames.join("、")}</p>}
            </>
          )}
          {game.survivorNames && (
            <div className="result-banner win">
              🏆 勝ち残り
              <br />
              {game.survivorNames.join("、")}
            </div>
          )}
        </section>
      )}
      {game.screen === "final" &&
        (game.winners.length === 0 ? (
          <p className="big" style={{ textAlign: "center" }}>
            まもなく発表します…
          </p>
        ) : (
          <div className="result-banner win" style={{ fontSize: 48 }}>
            🏆 勝者
            {game.winners.map((w) => (
              <div key={w.id}>
                {w.name}（{w.validCount} 枚）
              </div>
            ))}
          </div>
        ))}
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
