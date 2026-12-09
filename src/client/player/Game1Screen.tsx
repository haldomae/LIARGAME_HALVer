// 英雄ゲーム：配られた票を、同じ部屋の自分以外で勝ち残らせたい人に振り分ける
// 投票の確定可否はサーバーが判定する（ここでは入力の補助として同じ条件をボタンに反映するだけ）
import { useMemo, useState } from "react";
import type { Command } from "../../shared/commands";
import type { Game1Phase, Game1PlayerView, Game1RankEntry } from "../../shared/games/game1";
import type { User } from "../../shared/types";
import { Avatar } from "../avatar/Avatar";
import { Banner, EliminatedTag, GoldButton, Notice, ScreenTitle, StatusRow, pad2 } from "./components";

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
  const [draft, setDraft] = useState<Record<string, number>>(() => Object.fromEntries(game.candidates.map((c) => [c.id, game.myVotes[c.id] ?? 0])));
  // 部屋の移動で投票先が変わることがあるので、今の投票先の分だけ数える・送る
  const votes = Object.fromEntries(game.candidates.map((c) => [c.id, draft[c.id] ?? 0]));
  const used = total(votes);
  const left = game.ballots - used;
  const over = left < 0;
  const short = game.requireAllBallots && left !== 0;
  const changed = game.candidates.some((c) => (draft[c.id] ?? 0) !== (game.myVotes[c.id] ?? 0));
  const setCount = (id: string, n: number) => setDraft({ ...draft, [id]: Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)) });
  // 名前（またはID）で投票先を絞り込む。絞り込んでも入力中の票はそのまま
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = norm(query);
    return q ? game.candidates.filter((c) => norm(c.name).includes(q) || norm(c.id).includes(q)) : game.candidates;
  }, [game.candidates, query]);
  const submit = () => {
    send({ type: "game1/vote", votes });
  };

  return (
    <div className="nr-game">
      <ScreenTitle title="英雄ゲーム" turn={game.turn} aside={me.status === "eliminated" ? <EliminatedTag /> : undefined} />
      <StatusRow
        label={game.phase === "finished" && !game.announced ? "まもなく発表" : PHASE_LABEL[game.phase]}
        live={game.phase === "voting"}
        right={game.progress ? `${game.progress.voted} / ${game.progress.total} 名 投票済み` : undefined}
      />

      {game.myRoom === null ? (
        <Notice title="あなたはどの部屋にも入っていません" sub="運営の案内をお待ちください" />
      ) : (
        <>
          <p className="nr-meta">
            <span className="nr-label">所属</span>
            {game.myRoomName}
            {game.winnersPerRoom > 0 && <span className="nr-meta-note">勝ち残り 各部屋 {game.winnersPerRoom} 名</span>}
          </p>

          {game.myResult === "winner" && <Banner tone="win" title="あなたは勝ち残りました" />}
          {game.myResult === "loser" && <Banner tone="lose" title="敗退しました" sub="あなたのメダルは無効になりました" />}

          {game.phase === "setup" && <Notice title="まもなく投票が始まります" />}
          {/* 勝者は確定していても、運営が発表するまでは届かない */}
          {game.phase === "finished" && !game.announced && <Notice title="まもなく発表します" sub="勝ち残った人を発表します。そのままお待ちください" />}

          {game.phase === "voting" && (
            <div className="nr-ballot" aria-label="投票">
              <p className="nr-ballot-rule">{game.requireAllBallots ? "配られた票をすべて使ってください" : "票は使い残しても構いません"}</p>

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
                      const sent = game.myVotes[c.id] ?? 0;
                      return (
                        <li key={c.id} className={`nr-cand ${n > 0 ? "is-set" : ""}`}>
                          <Avatar avatar={c.avatar} className="nr-cand-av" />
                          <span className="nr-cand-name">
                            <span className="nr-cand-text">{c.name}</span>
                            {sent > 0 && <small>送信済み {sent}</small>}
                          </span>
                          <span className="nr-stepper">
                            <button type="button" aria-label={`${c.name}の票を減らす`} disabled={n <= 0} onClick={() => setCount(c.id, n - 1)}>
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
                            <button type="button" aria-label={`${c.name}の票を増やす`} onClick={() => setCount(c.id, n + 1)}>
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
                    配られた票 <b>{game.ballots}</b>
                  </span>
                  <span>
                    入力中 <b>{used}</b>
                  </span>
                  <span className={over || short ? "is-warn" : ""}>
                    残り <b>{left}</b>
                  </span>
                </div>
                <GoldButton disabled={over || short} onClick={submit}>
                  この内容で投票する
                </GoldButton>
                <p className={`nr-dock-hint ${over || short ? "is-warn" : ""}`} aria-live="polite">
                  {over
                    ? `配られた票より ${-left} 票多く入力しています`
                    : short
                      ? `あと ${left} 票を振り分けてください`
                      : game.voted
                        ? changed
                          ? "送信済みの内容から変更があります。もう一度投票すると置き換わります"
                          : `投票済み（${total(game.myVotes)} 票）。締切までは何度でも変更できます`
                        : "まだ投票していません"}
                </p>
              </div>
            </div>
          )}

          <Ranking ranking={game.ranking} meId={me.id} phase={game.phase} />
        </>
      )}
    </div>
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
            <Avatar avatar={r.avatar} className="nr-rank-av" />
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
