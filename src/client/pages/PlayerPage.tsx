// プレイヤー画面（デバッグ用）。動きの確認だけが目的で、見た目は Figma のデザインで作り直す
import { useState } from "react";
import { RULES } from "../../shared/rules";
import type { PlayerView } from "../../shared/views";
import { ErrorToast, SingleInputLogin, StatusBadge } from "../components/Common";
import { useGameConnection } from "../lib/connection";
import { load, save } from "../lib/storage";

const ID_KEY = "liargame.playerId";

export function PlayerPage() {
  const [userId, setUserId] = useState<string | null>(() => load(ID_KEY));
  const conn = useGameConnection<PlayerView>(userId ? { role: "player", id: userId } : null);
  const [panel, setPanel] = useState<"medals" | "rules" | null>(null);

  const logout = () => {
    save(ID_KEY, null);
    setUserId(null);
  };

  if (!userId || conn.rejected) {
    const error = conn.rejected === "unknown_user" ? "このIDは登録されていません" : conn.rejected === "deleted" ? "アカウントが削除されました" : null;
    return (
      <SingleInputLogin
        title="ログイン"
        label="ID"
        error={error}
        onSubmit={(id) => {
          save(ID_KEY, id);
          setUserId(id);
        }}
      />
    );
  }

  const view = conn.view;
  return (
    <>
      <header>
        <span className="grow">
          {view ? `${view.me.name}（${view.me.status === "active" ? "有効" : "敗退"}）` : "…"} <StatusBadge status={conn.status} />
        </span>
        <button onClick={() => setPanel(panel === "medals" ? null : "medals")}>メダル</button>
        <button onClick={() => setPanel(panel === "rules" ? null : "rules")}>ルール</button>
      </header>

      {view && panel === "medals" && (
        <div className="panel">
          <h2>メダル保有状況</h2>
          <table>
            <tbody>
              {view.medals.map((m) => (
                <tr key={m.ownerId} className={m.valid ? "" : "invalid"}>
                  <td>{m.ownerName}のメダル</td>
                  <td>{m.count} 枚</td>
                  <td>{m.valid ? "" : "無効"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={() => setPanel(null)}>閉じる</button>
        </div>
      )}
      {view && panel === "rules" && (
        <div className="panel">
          <h2>{RULES[view.screen].title}</h2>
          <p>{RULES[view.screen].body}</p>
          <button onClick={() => setPanel(null)}>閉じる</button>
        </div>
      )}

      <main>{view ? <GameArea view={view} /> : <p>読み込み中…</p>}</main>
      <p className="muted" style={{ textAlign: "center" }}>
        <button onClick={logout}>ログアウト</button>
      </p>
      <ErrorToast message={conn.error} />
    </>
  );
}

function GameArea({ view }: { view: PlayerView }) {
  const game = view.game;
  switch (game.screen) {
    case "waiting":
      return (
        <section>
          <p className="big">待機中</p>
          <p>次のゲームが始まるまでお待ちください。</p>
        </section>
      );
    case "game2":
      return (
        <section>
          <h2>密輸ゲーム（{game.phase}）</h2>
          <p>{game.myGroup === null ? "あなたは観戦中です" : `あなたは ${game.groups[game.myGroup]?.name} です`}</p>
          <div className="grid2">
            {game.groups.map((g) => (
              <div key={g.no} style={{ border: "1px solid #ccc", padding: 8, fontWeight: g.no === game.myGroup ? "bold" : undefined }}>
                <div>{g.name}{game.winner === g.no && " 🏆"}</div>
                <div>所持金：{g.cash}</div>
                <div>密輸額：{g.smuggled}</div>
                <div className="muted">{g.members.length} 人</div>
              </div>
            ))}
          </div>
        </section>
      );
    case "game1":
    case "game3":
      return (
        <section>
          <h2>{RULES[game.screen].title}</h2>
          <p className="muted">
            未実装（phase: {game.phase} / turn: {game.turn}）
          </p>
        </section>
      );
  }
}
