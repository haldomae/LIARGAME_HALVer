// 英雄ゲーム：配られた票を、同じ部屋の自分以外で勝ち残らせたい人に振り分ける
// 投票は「追加」だけ。送った票は締切前でも変更できず、投票先も画面に残さない（スマホを見せて投票先を証明できないように）
// 投票の確定可否はサーバーが判定する（ここでは入力の補助として同じ条件をボタンに反映するだけ）
import { useEffect, useMemo, useState } from "react";
import type { Command } from "../../shared/commands";
import type { Game1Phase, Game1PlayerView, Game1RankEntry } from "../../shared/games/game1";
import type { User } from "../../shared/types";
import { ActionCard, Banner, GoldButton, Notice, ScreenTitle, StatusRow, pad2 } from "./components";

const PHASE_LABEL: Record<Game1Phase, string> = {
  setup: "準備中",
  voting: "投票受付中",
  result: "結果発表",
  finished: "勝者発表",
};

const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
/** 検索用に整える（空白を除き、英字は小文字に） */
const norm = (t: string) => t.replace(/[\s\u3000]/g, "").toLowerCase();

export function Game1Screen({ game, me, send }: { game: Game1PlayerView; me: User; send: (c: Command) => void }) {
  // これから追加で送る票（送った票は変更できないので、ここには入れない）
  const [draft, setDraft] = useState<Record<string, number>>({});
  // 送信が受け付けられたら（使った票数が増えたら）入力をまっさらに戻す
  useEffect(() => setDraft({}), [game.used]);
  // 部屋の移動で投票先が変わることがあるので、今の投票先の分だけ数える・送る
  const votes = Object.fromEntries(game.candidates.map((c) => [c.id, draft[c.id] ?? 0]).filter(([, n]) => (n as number) > 0));
  const adding = total(votes);
  const remaining = game.ballots - game.used;
  const left = remaining - adding;
  const over = left < 0;
  const short = adding === 0;
  const setCount = (id: string, n: number) => setDraft((d) => ({ ...d, [id]: Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)) }));
  // ＋・−は直前の値から増減する（素早く続けて押しても、押した回数だけ数える）
  const step = (id: string, delta: number) => setDraft((d) => ({ ...d, [id]: Math.max(0, (d[id] ?? 0) + delta) }));
  // 名前（またはID）で投票先を絞り込む。絞り込んでも入力中の票はそのまま
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = norm(query);
    return q ? game.candidates.filter((c) => norm(c.name).includes(q) || norm(c.id).includes(q)) : game.candidates;
  }, [game.candidates, query]);
  const submit = () => {
    // 送った票は取り消せないので、送る前に確認する
    if (!confirm(`${adding} 票を投票します。\n送った票は締切まで変更できません。よろしいですか？`)) return;
    send({ type: "game1/vote", votes });
  };

  return (
    <div className="nr-game">
      <ScreenTitle title="英雄ゲーム" turn={game.turn} totalTurns={game.totalTurns} />
      <StatusRow
        label={game.phase === "finished" && !game.announced ? "まもなく発表" : PHASE_LABEL[game.phase]}
        live={game.phase === "voting"}
        right={game.progress ? `${game.progress.voted} / ${game.progress.total} 名 投票済み` : undefined}
      />

      {game.myRoom === null ? (
        <Notice title="あなたはどのチームにも入っていません" sub="運営の案内をお待ちください" />
      ) : (
        <>
          <Game1Action game={game} remaining={remaining} />
          {/* 配られた票・使った票・残りの票（投票中は下の投票欄に出す） */}
          {game.phase !== "voting" && game.turn > 0 && (
            <div className="nr-stats" aria-label="今のターンの票">
              <span>
                配られた票 <b>{game.ballots}</b>
              </span>
              <span>
                使った票 <b>{game.used}</b>
              </span>
              <span>
                残り <b>{Math.max(0, game.ballots - game.used)}</b>
              </span>
            </div>
          )}
          {game.winnersPerRoom > 0 && <p className="nr-hint">勝ち残りは各チーム {game.winnersPerRoom} 名（累計得票の多い順）</p>}

          {game.myResult === "winner" && <Banner tone="win" title="あなたは勝ち残りました" />}
          {game.myResult === "loser" && <Banner tone="lose" title="敗退しました" sub="あなたのメダルは無効になりました" />}

          {game.phase === "setup" && <Notice title="まもなく投票が始まります" />}
          {/* 勝者は確定していても、運営が発表するまでは届かない */}
          {game.phase === "finished" && !game.announced && <Notice title="まもなく発表します" sub="勝ち残った人を発表します。そのままお待ちください" />}

          {game.phase === "voting" && (
            <div className="nr-ballot" aria-label="投票">
              <p className="nr-ballot-rule">
                送った票は変更できません。残りの票は追加で投票できます
                <br />
                {game.unusedMode === "carry" ? "使わなかった票は次の回戦に繰り越します" : "締切までに使わなかった票は消えます"}
              </p>

              {game.candidates.length === 0 ? (
                <p className="nr-empty">投票できる相手がいません</p>
              ) : (
                <>
                  <label className="nr-search">
                    <span className="nr-label">名前で探す</span>
                    <input
                      className="nr-search-input"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="名前またはIDの一部"
                      enterKeyHint="search"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </label>
                  <p className="nr-search-count" aria-live="polite">
                    {query ? `${shown.length} / ${game.candidates.length} 人を表示` : `投票できる相手 ${game.candidates.length} 人`}
                  </p>
                  <ul className="nr-cand-list">
                    {shown.map((c) => {
                      const n = draft[c.id] ?? 0;
                      return (
                        <li key={c.id} className={`nr-cand ${n > 0 ? "is-set" : ""}`}>
                          <span className="nr-cand-name">
                            <span className="nr-cand-text">{c.name}</span>
                          </span>
                          <span className="nr-stepper">
                            <button type="button" aria-label={`${c.name}の票を減らす`} disabled={n <= 0} onClick={() => step(c.id, -1)}>
                              −
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              aria-label={`${c.name}への票数`}
                              value={String(n)}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setCount(c.id, Number(e.target.value))}
                            />
                            <button type="button" aria-label={`${c.name}の票を増やす`} onClick={() => step(c.id, 1)}>
                              ＋
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {shown.length === 0 && <p className="nr-empty">「{query}」に当てはまる人はいません</p>}
                </>
              )}

              {/* 残り票数と投票ボタン。投票先の一覧を見ている間は画面の下に固定し、一覧の後ろでは元の位置に戻る */}
              <div className="nr-ballot-dock">
                <div className="nr-dock-meter">
                  <span>
                    投票済み <b>{game.used}</b>
                  </span>
                  <span>
                    入力中 <b>{adding}</b>
                  </span>
                  <span className={over || short ? "is-warn" : ""}>
                    残り <b>{left}</b>
                  </span>
                </div>
                <GoldButton disabled={over || short || remaining <= 0} onClick={submit}>
                  {adding > 0 ? `${adding} 票を投票する` : "投票する"}
                </GoldButton>
                <p className={`nr-dock-hint ${over || short ? "is-warn" : ""}`} aria-live="polite">
                  {remaining <= 0
                    ? `${game.ballots} 票すべて投票しました`
                    : over
                      ? `残りの票より ${-left} 票多く入力しています`
                      : short
                        ? game.used > 0
                          ? `${game.used} 票を投票済み・残り ${remaining} 票（投票先は表示しません）`
                          : `${game.ballots} 票を振り分けてください`
                        : `送ると変更できません（残り ${remaining} 票のうち ${adding} 票）`}
                </p>
              </div>
            </div>
          )}

          <RoomRankings game={game} meId={me.id} />
        </>
      )}
    </div>
  );
}

/** 操作すべき内容（英雄ゲーム） */
function Game1Action({ game, remaining }: { game: Game1PlayerView; remaining: number }) {
  if (game.phase === "voting") {
    if (remaining > 0) {
      return (
        <ActionCard
          title={`同じチームの人に投票してください（残り ${remaining} 票）`}
          sub={game.used > 0 ? `${game.used} 票は投票済み。残りを追加で投票できます` : `${game.ballots} 票を、勝ち残らせたい人に振り分けます`}
        />
      );
    }
    return <ActionCard tone="done" title={`${game.ballots} 票すべて投票しました`} sub="締切までお待ちください" />;
  }
  if (game.phase === "setup") return <ActionCard tone="wait" title="まもなく投票が始まります" />;
  if (game.phase === "result") return <ActionCard tone="wait" title="このターンの投票は締め切りました" sub="次のターンをお待ちください" />;
  return null;
}

/** 3教室の公開済みランキング（自分の教室を最初に開く）。締め切った回戦までの結果だけが届く */
function RoomRankings({ game, meId }: { game: Game1PlayerView; meId: string }) {
  const [room, setRoom] = useState<number>(game.myRoom ?? 0);
  const rooms = game.rooms.length ? game.rooms : [];
  const current = rooms.find((r) => r.no === room) ?? rooms[0];
  if (!current) return <Ranking ranking={game.ranking} meId={meId} phase={game.phase} />;
  return (
    <>
      <div className="nr-room-tabs" role="tablist" aria-label="チーム">
        {rooms.map((r) => (
          <button key={r.no} type="button" role="tab" aria-selected={r.no === current.no} className={`nr-room-tab ${r.no === current.no ? "is-current" : ""}`} onClick={() => setRoom(r.no)}>
            {r.name}
            {r.no === game.myRoom && <small>あなた</small>}
          </button>
        ))}
      </div>
      <Ranking ranking={current.ranking} meId={meId} phase={game.phase} />
    </>
  );
}

function Ranking({ ranking, meId, phase }: { ranking: Game1RankEntry[]; meId: string; phase: Game1Phase }) {
  return (
    <div className="nr-ranking" aria-label="得票ランキング">
      <div className="nr-ranking-head">
        <h2 className="nr-section-title">得票ランキング</h2>
        <span className="nr-dim">{phase === "voting" ? "前ターンまでの累計・多い順" : "累計・多い順"}</span>
      </div>
      <ol className="nr-rank-list">
        {ranking.map((r) => (
          <li key={r.id} className={`nr-rank-row ${r.id === meId ? "is-me" : ""} ${r.winner ? "is-winner" : ""}`}>
            <span className="nr-rank-no">{pad2(r.rank)}</span>
            <span className="nr-rank-name">
              {r.name}
              {r.id === meId && <small className="nr-rank-tag">あなた</small>}
              {r.winner && <small className="nr-rank-tag is-gold">勝ち残り</small>}
            </span>
            <span className="nr-rank-last">前ターン {r.lastTurn}</span>
            <span className="nr-rank-total">
              {r.total}
              <small>票</small>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
