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
      <ScreenTitle title="密輸ゲーム" />
      <StatusRow
        label={PHASE_LABEL[game.phase]}
        live={game.phase === "playing"}
        right={game.phase === "setup" ? `全${game.battles.totalBattles}回戦` : `第${game.battles.nextBattle}回戦 / 全${game.battles.totalBattles}回戦`}
      />
      {game.phase === "playing" && (
        <ActionCard
          tone="wait"
          title={myGroup ? `${myGroup.name}で対戦中です` : "対戦中です"}
          sub={me.status === "eliminated" && !myGroup ? "敗退しているため、密輸ゲームには参加しません" : "対戦の順番と役割は、運営の案内に従ってください"}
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
      {/* 敗退者には詳細な対戦情報は出さない（自分が敗退していることを明確にする） */}
      {me.status === "eliminated" && !myGroup ? (
        <Banner tone="lose" title="あなたは敗退しています" sub="メダル確認・ルール確認は引き続き使えます" />
      ) : (
        <>
          <div className="nr-g2">
            <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} myGroup={game.myGroup} />
          </div>
          <p className="nr-hint">勝敗は、所持金と密輸済み資金の合計（最終資金）で決まります</p>
        </>
      )}
    </div>
  );
}
