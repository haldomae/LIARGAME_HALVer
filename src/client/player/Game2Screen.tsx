// 密輸ゲーム：金額は管理者だけが操作する。プレイヤーの画面は表示のみ
import type { Game2Phase, Game2PlayerView } from "../../shared/games/game2";
import type { User } from "../../shared/types";
import { formatYen } from "../../shared/money";
import { Game2Board } from "../components/Game2Board";
import { Banner, EliminatedTag, ScreenTitle, StatusRow } from "./components";

const PHASE_LABEL: Record<Game2Phase, string> = { setup: "準備中", playing: "進行中", finished: "決着" };

export function Game2Screen({ game, me }: { game: Game2PlayerView; me: User }) {
  const myGroup = game.myGroup === null ? null : game.groups[game.myGroup];
  return (
    <div className="nr-game">
      <ScreenTitle title="密輸ゲーム" turn={game.battles.turn} totalTurns={game.battles.totalTurns} aside={me.status === "eliminated" ? <EliminatedTag /> : undefined} />
      <StatusRow
        label={PHASE_LABEL[game.phase]}
        live={game.phase === "playing"}
        right={game.battles.total > 0 ? `第${game.battles.total}戦まで` : undefined}
      />
      <p className="nr-meta">
        <span className="nr-label">所属</span>
        {myGroup ? myGroup.name : "観戦中"}
      </p>
      {game.winner !== null && game.myGroup !== null && (
        <Banner tone={game.winner === game.myGroup ? "win" : "lose"} title={game.winner === game.myGroup ? "あなたのグループの勝利です" : "あなたのグループは敗北しました"} />
      )}
      {game.myStats && game.myStats.smuggleCount + game.myStats.inspectCount > 0 && (
        <p className="nr-meta">
          <span className="nr-label">あなたの記録</span>
          密輸 {game.myStats.smuggleSuccess}/{game.myStats.smuggleCount} 回成功（{formatYen(game.myStats.smuggledAmount)}）・検査 {game.myStats.inspectSuccess}/{game.myStats.inspectCount}{" "}
          回成功（{formatYen(game.myStats.gainedAmount)}）
        </p>
      )}
      <div className="nr-g2">
        <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} myGroup={game.myGroup} />
      </div>
      <p className="nr-hint">比較バーは、各グループの所持金と密輸額の合計です</p>
    </div>
  );
}
