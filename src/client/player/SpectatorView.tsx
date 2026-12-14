// 観戦モード（スマホ）：中継画面と同じ公開データを、スマホで見やすく並べる
// 新しい通信の仕組みは作らず、中継画面用のデータを観戦用の接続（最大1秒に1回）で受け取る。未発表の情報は届かない
import type { Game1ScreenView } from "../../shared/games/game1";
import type { Game2ScreenView } from "../../shared/games/game2";
import { voidReason, type Game3ScreenView } from "../../shared/games/game3";
import type { FinalScreenView } from "../../shared/final";
import { formatYen } from "../../shared/money";
import type { ScreenView } from "../../shared/views";
import type { ConnectionStatus } from "../lib/connection";
import { formatRemaining, useTimerRemaining } from "../lib/timer";
import { FramedCard, Notice, pad2 } from "./components";

const GAME_TITLE = { waiting: "待機中", game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決", final: "最終結果" } as const;
const GAME_NO = { waiting: "HGT LIVE", game1: "GAME 01", game2: "GAME 02", game3: "GAME 03", final: "FINAL" } as const;

export function SpectatorView({ view, status, clockOffset }: { view: ScreenView | null; status: ConnectionStatus; clockOffset: number }) {
  if (!view) return <Notice title={status === "open" ? "読み込み中…" : "接続しています…"} />;
  const g = view.game;
  // 密輸ゲームのターンは対戦の進み具合から出す
  const turnNo = g.screen === "game2" ? g.battles.turn : "turn" in g ? g.turn : 0;
  const turn = turnNo > 0 ? turnNo : null;
  const totalTurns = g.screen === "game2" ? g.battles.totalTurns : "totalTurns" in g ? g.totalTurns : 0;
  return (
    <div className="nr-live">
      <div className="nr-live-head">
        <span className="nr-label">{GAME_NO[g.screen]}</span>
        <h2 className="nr-live-title">{GAME_TITLE[g.screen]}</h2>
        {turn !== null && (
          <span className="nr-live-turn">
            ターン <b>{pad2(turn)}</b>
            {totalTurns > 0 && ` / ${pad2(totalTurns)}`}
          </span>
        )}
      </div>
      {view.timer && <LiveTimer view={view} clockOffset={clockOffset} />}
      {view.notice && (
        <FramedCard label={`${{ waiting: "待機", break: "休憩", move: "移動" }[view.notice.kind]}のご案内`} ornament={false}>
          <p className="nr-notice-title">{view.notice.title}</p>
          {view.notice.body && <p className="nr-text">{view.notice.body}</p>}
          {(view.notice.next || view.notice.startAt) && (
            <p className="nr-hint">
              {view.notice.next && `次は ${view.notice.next}`}
              {view.notice.startAt && `（${view.notice.startAt} 開始予定）`}
            </p>
          )}
        </FramedCard>
      )}
      {g.screen === "game1" && <LiveGame1 game={g} />}
      {g.screen === "game2" && <LiveGame2 game={g} />}
      {g.screen === "game3" && <LiveGame3 game={g} />}
      {g.screen === "final" && <LiveFinal game={g} />}
      {g.screen === "waiting" && view.medalRanking && <LiveRanking view={view} />}
      {view.missions.length > 0 && (
        <FramedCard label={`シークレットミッション達成（${view.missions.length} 名）`} ornament={false}>
          <ul className="nr-live-missions">
            {view.missions.map((m) => (
              <li key={`${m.name}-${m.at}`}>
                <b>{m.name}</b>　{m.title}
              </li>
            ))}
          </ul>
        </FramedCard>
      )}
    </div>
  );
}

function LiveTimer({ view, clockOffset }: { view: ScreenView; clockOffset: number }) {
  const remaining = useTimerRemaining(view.timer, clockOffset) ?? 0;
  return (
    <div className={`nr-timer ${view.timer!.endsAt === null ? "is-paused" : remaining === 0 ? "is-over" : ""}`}>
      <span className="nr-timer-label">{view.timer!.label}</span>
      <span className="nr-timer-value">{formatRemaining(remaining)}</span>
    </div>
  );
}

function LiveRanking({ view }: { view: ScreenView }) {
  const r = view.medalRanking!;
  return (
    <FramedCard label={`メダルランキング（${new Date(r.at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })} 時点）`} ornament={false}>
      <ol className="nr-rank-list">
        {r.entries.slice(0, 30).map((e) => (
          <li key={e.userId} className="nr-rank-row">
            <span className="nr-rank-no">{pad2(e.rank)}</span>
            <span className="nr-rank-name">{e.name}</span>
            <span className="nr-rank-total">
              {e.score}
              <small>{e.score === e.validCount ? "枚" : "点"}</small>
            </span>
          </li>
        ))}
      </ol>
    </FramedCard>
  );
}

function LiveGame1({ game }: { game: Game1ScreenView }) {
  const voting = game.phase === "voting" || game.phase === "setup";
  return (
    <>
      {game.phase === "finished" && !game.announced && <Notice title="まもなく勝者を発表します" />}
      {game.rooms
        .filter((r) => r.ranking.length > 0)
        .map((room) => (
          <FramedCard key={room.no} label={`${room.name}（${room.ranking.length} 名）`} ornament={false}>
            {room.progress && (
              <p className="nr-live-progress">
                投票済み <b>{room.progress.voted}</b> / {room.progress.total} 名
                <span className="nr-live-bar">
                  <span style={{ width: `${room.progress.total ? (room.progress.voted / room.progress.total) * 100 : 0}%` }} />
                </span>
              </p>
            )}
            {(!voting || game.turn >= 2) && (
              <>
                <p className="nr-label">{voting ? `ターン${game.turn - 1}までの累計` : game.phase === "result" ? `ターン${game.turn} 結果` : "勝ち残り"}</p>
                <ol className="nr-rank-list">
                  {room.ranking.map((r) => (
                    <li key={r.id} className={`nr-rank-row ${r.winner ? "is-winner" : ""}`}>
                      <span className="nr-rank-no">{pad2(r.rank)}</span>
                      <span className="nr-rank-name">
                        {r.name}
                        {r.winner && <span className="nr-rank-tag is-gold">勝ち残り</span>}
                      </span>
                      <span className="nr-rank-total">
                        {r.total}
                        <small>票</small>
                      </span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </FramedCard>
        ))}
    </>
  );
}

function LiveGame2({ game }: { game: Game2ScreenView }) {
  const b = game.battles;
  return (
    <>
      <div className="nr-live-groups">
        {game.groups.map((g) => (
          <div key={g.no} className={`nr-live-group ${game.winner === g.no ? "is-winner" : ""}`}>
            <p className="nr-label">
              {g.name}
              {game.winner === g.no && " 勝利"}
            </p>
            <p className="nr-live-money">{formatYen(g.cash + g.smuggled)}</p>
            <p className="nr-hint">
              所持金 {formatYen(g.cash)}・密輸額 {formatYen(g.smuggled)}
            </p>
          </div>
        ))}
      </div>
      <FramedCard label={`ターン ${b.turn}${b.totalTurns > 0 ? ` / ${b.totalTurns}` : ""}（第${b.total}戦）・密輸した回数 A ${b.counts[0]}・B ${b.counts[1]}`} ornament={false}>
        {b.recent.length === 0 ? (
          <p className="nr-hint">まだ対戦はありません</p>
        ) : (
          <ol className="nr-rank-list">
            {b.recent.slice(0, 12).map((r) => (
              <li key={r.no} className="nr-rank-row">
                <span className="nr-rank-no">{r.no}</span>
                <span className="nr-rank-name">
                  {game.groups[r.attacker]?.name}
                  {r.smugglerName && `（${r.smugglerName}）`}
                </span>
                <span className="nr-rank-total">
                  {r.result === "smuggled" ? `密輸成功 ${formatYen(r.amount)}` : r.result === "caught" ? `検査成功 ${formatYen(r.amount)}` : r.result === "falseDoubt" ? "ダウト失敗" : "空でパス"}
                </span>
              </li>
            ))}
          </ol>
        )}
      </FramedCard>
    </>
  );
}

function LiveGame3({ game }: { game: Game3ScreenView }) {
  const r = game.result;
  return (
    <>
      <p className="nr-meta">
        <span className="nr-label">質問者</span>
        {game.ownerName ?? "未定"}
        <span className="nr-meta-note">勝ち残り {game.activeCount} 名</span>
      </p>
      {game.question && (
        <FramedCard label={game.revote ? "再投票" : `質問 ${pad2(game.turn)}`}>
          <p className="nr-question">{game.question}</p>
        </FramedCard>
      )}
      {game.progress && (
        <p className="nr-live-progress">
          投票済み <b>{game.progress.answered}</b> / {game.progress.total} 名
        </p>
      )}
      {r && (
        <FramedCard label="結果" ornament={false}>
          <p className="nr-text">
            YES <b>{r.yes}</b> ／ NO <b>{r.no}</b>
          </p>
          <p className="nr-verdict">{r.majority === null ? `${voidReason(r)}のため無効` : `少数派は「${r.majority === "yes" ? "NO" : "YES"}」`}</p>
          {r.eliminatedNames.length > 0 && <p className="nr-hint">敗退 {r.eliminatedNames.length} 名：{r.eliminatedNames.join("、")}</p>}
        </FramedCard>
      )}
      {game.survivorNames && <Notice title="勝ち残り" sub={game.survivorNames.join("、") || "なし"} />}
      {game.history.length > 0 && (
        <FramedCard label="これまでの結果" ornament={false}>
          <ol className="nr-rank-list">
            {[...game.history].reverse().map((h, i) => (
              <li key={i} className="nr-rank-row">
                <span className="nr-rank-no">{pad2(h.turn)}</span>
                <span className="nr-rank-name">
                  {h.revote && "［再投票］"}
                  {h.question}
                </span>
                <span className="nr-rank-total">{h.majority === null ? "無効" : `少数派 ${h.majority === "yes" ? "NO" : "YES"}`}</span>
              </li>
            ))}
          </ol>
        </FramedCard>
      )}
    </>
  );
}

function LiveFinal({ game }: { game: FinalScreenView }) {
  if (game.revealed.length === 0) return <Notice title={game.nextRank ? `まもなく ${game.nextRank}位を発表します` : "まもなく発表します"} />;
  return (
    <FramedCard label="TOP 5">
      <ol className="nr-winner-list">
        {[...game.revealed]
          .sort((a, b) => a.rank - b.rank)
          .map((w) => (
            <li key={w.id} className={w.rank === 1 ? "is-champion" : ""}>
              <span className="nr-rank-no">{pad2(w.rank)}</span>
              <span className="nr-winner-name">{w.name}</span>
              <span className="nr-winner-medal">
                <b>{w.score}</b> {game.scoring === "points" ? "点" : "枚"}
              </span>
            </li>
          ))}
      </ol>
    </FramedCard>
  );
}
