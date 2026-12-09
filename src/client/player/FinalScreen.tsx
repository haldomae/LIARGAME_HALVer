// 最終結果：管理者が勝者を発表するまでは「まもなく発表します」（確定していても、発表前は勝者が届かない）
import type { FinalPlayerView } from "../../shared/final";
import { Avatar } from "../avatar/Avatar";
import { Banner, FramedCard, Notice, ScreenTitle, pad2 } from "./components";

export function FinalScreen({ game }: { game: FinalPlayerView }) {
  return (
    <div className="nr-game">
      <ScreenTitle title="最終結果" />
      {game.winners.length === 0 ? (
        <Notice title="まもなく発表します" sub="そのままお待ちください" />
      ) : (
        <>
          {game.amIWinner && <Banner tone="win" title="おめでとうございます" sub="あなたは勝者です" />}
          <FramedCard label="勝者">
            <ol className="nr-winner-list">
              {game.winners.map((w, i) => (
                <li key={w.id}>
                  <span className="nr-rank-no">{pad2(i + 1)}</span>
                  <Avatar avatar={w.avatar} className="nr-winner-av" />
                  <span className="nr-winner-name">{w.name}</span>
                  <span className="nr-winner-medal">
                    有効なメダル <b>{w.validCount}</b> 枚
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
