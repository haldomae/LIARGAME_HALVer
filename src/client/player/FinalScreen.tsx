// 最終結果（TOP5）：5位から1位に向けて、運営が1つずつ発表する。発表前の順位はサーバーから届かない
import type { FinalPlayerView } from "../../shared/final";
import { Banner, FramedCard, Notice, ScreenTitle, pad2 } from "./components";

export function FinalScreen({ game }: { game: FinalPlayerView }) {
  const unit = game.scoring === "points" ? "点" : "枚";
  // 上位から並べる（発表は5位から）。最後に発表した順位を強調する
  const list = [...game.revealed].sort((a, b) => a.rank - b.rank);
  const latest = game.revealed.at(-1)?.rank ?? null;
  return (
    <div className="nr-game">
      <ScreenTitle title="最終結果" />
      {!game.frozen && <Notice title="まもなく発表します" sub="そのままお待ちください" />}
      {game.frozen && list.length === 0 && (
        <Notice title={game.nextRank ? `まもなく ${game.nextRank}位を発表します` : "まもなく発表します"} sub="上位5名を、5位から順に発表します" />
      )}
      {game.myAward && (
        <Banner tone="win" title={game.myAward.rank === 1 ? "優勝おめでとうございます" : `あなたは ${game.myAward.rank}位です`} sub="おめでとうございます" />
      )}
      {list.length > 0 && (
        <FramedCard label="TOP 5">
          <ol className="nr-winner-list">
            {list.map((w) => (
              <li key={w.id} className={`${w.rank === 1 ? "is-champion" : ""} ${w.rank === latest ? "is-latest" : ""}`}>
                <span className="nr-rank-no">{pad2(w.rank)}</span>
                <span className="nr-winner-name">{w.name}</span>
                <span className="nr-winner-medal">
                  {game.scoring === "points" ? "得点" : "有効なメダル"} <b>{w.score}</b> {unit}
                </span>
              </li>
            ))}
          </ol>
        </FramedCard>
      )}
      {game.frozen && !game.done && list.length > 0 && game.nextRank && <p className="nr-hint">次は {game.nextRank}位の発表です</p>}
    </div>
  );
}
