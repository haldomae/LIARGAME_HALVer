// 密輸ゲーム：金額は管理者だけが操作する。プレイヤーの画面は表示のみ
import type { Game2Phase, Game2PlayerView } from "../../shared/games/game2";
import type { User } from "../../shared/types";
import { formatYen } from "../../shared/money";
import { Game2Board } from "../components/Game2Board";
import { ActionCard, Banner, ScreenTitle, StatusRow } from "./components";

const PHASE_LABEL: Record<Game2Phase, string> = { setup: "準備中", playing: "進行中", finished: "決着" };

export function Game2Screen({ game, me }: { game: Game2PlayerView; me: User }) {
  const myGroup = game.myGroup === null ? null : game.groups[game.myGroup];
  return (
    <div className="nr-game">
      <ScreenTitle title="密輸ゲーム" turn={game.battles.turn} totalTurns={game.battles.totalTurns} />
      <StatusRow
        label={PHASE_LABEL[game.phase]}
        live={game.phase === "playing"}
        right={game.battles.total > 0 ? `第${game.battles.total}戦まで` : undefined}
      />
      {game.phase === "playing" && (
        <ActionCard
          tone="wait"
          title={myGroup ? `${myGroup.name}で対戦中です` : "対戦中です"}
          sub={me.status === "eliminated" && !myGroup ? "敗退者はグループに入りません。結果はこの画面で確認できます" : "対戦の順番と役割は、運営の案内に従ってください"}
        />
      )}
      {game.phase === "setup" && <ActionCard tone="wait" title="まもなく密輸ゲームが始まります" sub={myGroup ? `あなたは ${myGroup.name} です` : undefined} />}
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
