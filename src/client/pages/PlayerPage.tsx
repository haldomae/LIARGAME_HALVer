// プレイヤー画面（デバッグ用）。動きの確認だけが目的で、見た目は Figma のデザインで作り直す
import { useState } from "react";
import type { Command } from "../../shared/commands";
import type { Game1PlayerView } from "../../shared/games/game1";
import { RULES } from "../../shared/rules";
import type { PlayerView } from "../../shared/views";
import { ErrorToast, Modal, SingleInputLogin, StatusBadge } from "../components/Common";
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
        <Modal title="メダル保有状況" onClose={() => setPanel(null)}>
          <p>
            有効なメダル：合計 <b>{view.medals.filter((m) => m.valid).reduce((a, m) => a + m.count, 0)}</b> 枚
          </p>
          {/* 並び順はサーバーで決める（有効なものが先・枚数の多い順） */}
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
        </Modal>
      )}
      {view && panel === "rules" && (
        <Modal title={RULES[view.screen].title} onClose={() => setPanel(null)}>
          <p>{RULES[view.screen].body}</p>
        </Modal>
      )}

      <main>{view ? <GameArea view={view} send={conn.send} /> : <p>読み込み中…</p>}</main>
      <p className="muted" style={{ textAlign: "center" }}>
        <button onClick={logout}>ログアウト</button>
      </p>
      <ErrorToast message={conn.error} />
    </>
  );
}

function GameArea({ view, send }: { view: PlayerView; send: (c: Command) => void }) {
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
      // ターンが変わったら入力欄を作り直す
      return <Game1Area key={game.turn} game={game} send={send} />;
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

function Game1Area({ game, send }: { game: Game1PlayerView; send: (c: Command) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(game.candidates.map((c) => [c.id, String(game.myVotes[c.id] ?? 0)])),
  );
  // 部屋の移動で投票先が変わることがあるので、今の投票先の分だけ数える・送る
  const votes = Object.fromEntries(game.candidates.map((c) => [c.id, Number(draft[c.id]) || 0]));
  const used = Object.values(votes).reduce((a, v) => a + v, 0);
  const submit = () => send({ type: "game1/vote", votes });
  return (
    <section>
      <h2>
        英雄ゲーム（ターン{game.turn} / {game.phase}）
      </h2>
      {game.myRoom === null ? (
        <p>あなたはどの部屋にも入っていません</p>
      ) : (
        <>
          {game.myResult === "winner" && <div className="result-banner win">🏆 あなたは勝者です</div>}
          {game.myResult === "loser" && <div className="result-banner lose">あなたは敗者です（メダルが無効になりました）</div>}
          <p>
            あなたは <b>{game.myRoomName}</b> です。配られた票：{game.ballots}票
          </p>
          {game.winnersPerRoom > 0 && game.phase !== "finished" && <p className="muted">各部屋の勝者：{game.winnersPerRoom} 人</p>}
          {game.phase === "voting" && (
            <>
              <table>
                <tbody>
                  {game.candidates.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>
                        <input type="number" min={0} value={draft[c.id] ?? "0"} onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })} style={{ width: 70 }} />票
                      </td>
                      <td className="muted">送信済み：{game.myVotes[c.id] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                入力中：{used} / {game.ballots}票 <button onClick={submit}>この内容で投票する</button>
              </p>
            </>
          )}
          <h3>得票（締め切ったターンまで・少ない順）</h3>
          <table>
            <thead>
              <tr>
                <th>名前</th>
                <th>前ターン</th>
                <th>累計</th>
              </tr>
            </thead>
            <tbody>
              {game.ranking.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.name}
                    {r.winner && " 🏆"}
                  </td>
                  <td>{r.lastTurn}</td>
                  <td>{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* 投票状況（表示場所は当面フッター） */}
          {game.progress && (
            <p className="muted">
              投票状況：{game.progress.voted} / {game.progress.total} 人が投票済み
            </p>
          )}
        </>
      )}
    </section>
  );
}
