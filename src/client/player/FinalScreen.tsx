// 総合ランキング：運営が公開すると、総合1位（CHAMPION）と全員の順位が届く。公開前の順位はサーバーから届かない
// 少数決の最終勝者（勝ち残り）と、メダルのポイントによる総合優勝は別に出す
import type { FinalPlayerView } from "../../shared/final";
import { Banner, FramedCard, Notice, ScreenTitle, pad2 } from "./components";

export function FinalScreen({ game }: { game: FinalPlayerView }) {
  const unit = game.scoring === "points" ? "点" : "pt";
  const me = game.myStanding;
  return (
    <div className="nr-game">
      <ScreenTitle title="総合ランキング" />
      {game.lastSurvivors.length > 0 && <p className="nr-hint">少数決の最終勝者：{game.lastSurvivors.join("、")}</p>}
      {!game.published && <Notice title="まもなく発表します" sub="有効メダルのポイント（1枚＝100ポイント）で順位を決めます" />}
      {game.published && (
        <>
          {me ? (
            <Banner tone="win" title={me.rank === 1 ? "総合優勝おめでとうございます" : `あなたは ${me.rank}位です`} sub={`有効メダル ${me.validCount}枚・${me.score.toLocaleString("ja-JP")}${unit}`} />
          ) : (
            <Banner tone="lose" title="ランキング外" sub="有効なメダルを持っていないため、ランキングには掲載されません" />
          )}
          <FramedCard label={game.champions.length > 1 ? `CHAMPION（同率1位 ${game.champions.length}名）` : "CHAMPION"}>
            <ol className="nr-winner-list">
              {game.champions.map((c) => (
                <li key={c.id} className="is-champion">
                  <span className="nr-rank-no">01</span>
                  <span className="nr-winner-name">{c.name}</span>
                  <span className="nr-winner-medal">
                    有効メダル <b>{c.validCount}</b> 枚・<b>{c.score.toLocaleString("ja-JP")}</b> {unit}
                  </span>
                </li>
              ))}
            </ol>
          </FramedCard>
          <FramedCard label={`RANKING（${game.standings.length}名）`}>
            <ol className="nr-winner-list">
              {game.standings.map((r) => (
                <li key={r.id} className={`${r.rank === 1 ? "is-champion" : ""} ${me?.id === r.id ? "is-latest" : ""}`}>
                  <span className="nr-rank-no">{pad2(r.rank)}</span>
                  <span className="nr-winner-name">{r.name}</span>
                  <span className="nr-winner-medal">
                    有効メダル <b>{r.validCount}</b> 枚・<b>{r.score.toLocaleString("ja-JP")}</b> {unit}
                  </span>
                </li>
              ))}
            </ol>
          </FramedCard>
        </>
      )}
    </div>
  );
}
