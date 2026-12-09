// プレイヤー画面（デザイン：ANALOG NOIR / HAL GAMING TOMOE）
// 接続・ログイン情報の保存・送るコマンドはデバッグ用画面のときと同じ。見た目だけを差し替えている
import { TimerStrip } from "../player/TimerStrip";
import { useCallback, useEffect, useState } from "react";
import type { Command } from "../../shared/commands";
import type { PlayerView } from "../../shared/views";
import { useGameConnection } from "../lib/connection";
import { load, save } from "../lib/storage";
import { FinalScreen } from "../player/FinalScreen";
import { FooterNav, Notice, NoirModal, NoirShell, ParticipantStrip, TopBar } from "../player/components";
import { Game1Screen } from "../player/Game1Screen";
import { Game2Screen } from "../player/Game2Screen";
import { Game3Screen } from "../player/Game3Screen";
import { LoginScreen } from "../player/LoginScreen";
import { WaitingScreen } from "../player/WaitingScreen";

const ID_KEY = "liargame.playerId";

export function PlayerPage() {
  const [userId, setUserId] = useState<string | null>(() => load(ID_KEY));
  const conn = useGameConnection<PlayerView>(userId ? { role: "player", id: userId } : null);
  const [panel, setPanel] = useState<"medals" | "rules" | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  useSafeAreaViewport();

  const logout = () => {
    save(ID_KEY, null);
    setUserId(null);
    setPanel(null);
  };

  if (!userId || conn.rejected) {
    const error = conn.rejected === "unknown_user" ? "このIDは登録されていません" : conn.rejected === "deleted" ? "アカウントが削除されました" : null;
    return (
      <LoginScreen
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
    <NoirShell
      top={<TopBar status={conn.status} />}
      footer={<FooterNav onMedals={() => setPanel("medals")} onRules={view && hasRules(view) ? () => setPanel("rules") : undefined} onLogout={logout} />}
      toast={conn.error}
    >
      {view ? (
        <>
          {view.timer && <TimerStrip timer={view.timer} clockOffset={conn.clockOffset} />}
          <GameArea view={view} send={conn.send} />
        </>
      ) : (
        <div className="nr-loading">
          <Notice title="接続しています…" />
        </div>
      )}

      {view && panel === "medals" && (
        <NoirModal
          title="メダル保有状況"
          onClose={closePanel}
          head={
            // 保有枚数は上に固定し、一覧だけをスクロールする
            <div className="nr-medal-total">
              <span className="nr-label">有効なメダルの合計</span>
              <span className="nr-medal-total-no">
                {view.medals.filter((m) => m.valid).reduce((a, m) => a + m.count, 0)}
                <small>枚</small>
              </span>
            </div>
          }
        >
          {/* 並び順はサーバーで決める（有効なものが先・枚数の多い順） */}
          {view.medals.length === 0 ? (
            <p className="nr-empty">メダルを持っていません</p>
          ) : (
            <ul className="nr-medal-list">
              {view.medals.map((m) => (
                <li key={m.ownerId} className={`nr-medal-row ${m.valid ? "" : "is-invalid"}`}>
                  <span className="nr-medal-name">
                    {m.ownerName}
                    <small>のメダル</small>
                  </span>
                  {!m.valid && <span className="nr-medal-invalid">無効</span>}
                  <span className="nr-medal-count">
                    {m.count}
                    <small>枚</small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="nr-modal-note">メダルの受け渡しは運営が行います。持ち主が敗退したメダルは無効になります。</p>
        </NoirModal>
      )}
      {view && panel === "rules" && hasRules(view) && (
        <NoirModal title={view.rule.title} onClose={closePanel}>
          <p className="nr-rule-body">{view.rule.body}</p>
        </NoirModal>
      )}
    </NoirShell>
  );
}

/** ルール確認を出す画面か。ゲーム中だけ出し、待機画面・最終結果では出さない */
function hasRules(view: PlayerView): boolean {
  return view.screen === "game1" || view.screen === "game2" || view.screen === "game3";
}

function GameArea({ view, send }: { view: PlayerView; send: (c: Command) => void }) {
  const game = view.game;
  switch (game.screen) {
    case "waiting":
      return (
        <>
          <ParticipantStrip name={view.me.name} id={view.me.id} eliminated={view.me.status === "eliminated"} />
          <WaitingScreen notice={view.notice} />
        </>
      );
    case "game1":
      // ターンが変わったら入力欄を作り直す
      return <Game1Screen key={game.turn} game={game} me={view.me} send={send} />;
    case "game2":
      return <Game2Screen game={game} me={view.me} />;
    case "game3":
      // ターンが変わったら入力欄を作り直す
      return <Game3Screen key={game.turn} game={game} me={view.me} send={send} />;
    case "final":
      return <FinalScreen game={game} />;
  }
}

/**
 * スマホの画面の端（ノッチ・ホームバー）まで使い、余白は CSS の env(safe-area-inset-*) で取る。
 * 管理画面・投影用画面に影響しないよう、参加者画面を開いている間だけ viewport を切り替える
 */
function useSafeAreaViewport(): void {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const before = meta.content;
    if (!/viewport-fit/.test(before)) meta.content = `${before}, viewport-fit=cover`;
    return () => {
      meta.content = before;
    };
  }, []);
}
