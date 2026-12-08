// プレイヤー画面（デザイン：ANALOG NOIR / HAL GAMING TOMOE）
// 接続・ログイン情報の保存・送るコマンドはデバッグ用画面のときと同じ。見た目だけを差し替えている
import { useCallback, useEffect, useRef, useState } from "react";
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
import { playSound, useSoundSetting } from "../player/sound";
import { WaitingScreen } from "../player/WaitingScreen";

const ID_KEY = "liargame.playerId";

export function PlayerPage() {
  const [userId, setUserId] = useState<string | null>(() => load(ID_KEY));
  const conn = useGameConnection<PlayerView>(userId ? { role: "player", id: userId } : null);
  const [panel, setPanel] = useState<"medals" | "rules" | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const [soundOn, toggleSound] = useSoundSetting();
  useSoundCues(conn.view);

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
      top={<TopBar status={conn.status} sound={{ on: soundOn, toggle: toggleSound }} />}
      footer={<FooterNav onMedals={() => setPanel("medals")} onRules={() => setPanel("rules")} onLogout={logout} />}
      toast={conn.error}
    >
      {view ? (
        <GameArea view={view} send={conn.send} />
      ) : (
        <div className="nr-loading">
          <Notice title="接続しています…" />
        </div>
      )}

      {view && panel === "medals" && (
        <NoirModal title="メダル保有状況" onClose={closePanel}>
          <div className="nr-medal-total">
            <span className="nr-label">有効なメダルの合計</span>
            <span className="nr-medal-total-no">
              {view.medals.filter((m) => m.valid).reduce((a, m) => a + m.count, 0)}
              <small>枚</small>
            </span>
          </div>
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
      {view && panel === "rules" && (
        <NoirModal title={view.rule.title} onClose={closePanel}>
          <p className="nr-rule-body">{view.rule.body}</p>
        </NoirModal>
      )}
    </NoirShell>
  );
}

function GameArea({ view, send }: { view: PlayerView; send: (c: Command) => void }) {
  const game = view.game;
  switch (game.screen) {
    case "waiting":
      return (
        <>
          <ParticipantStrip name={view.me.name} id={view.me.id} eliminated={view.me.status === "eliminated"} />
          <WaitingScreen />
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

/** 画面や進行が変わったときに効果音を鳴らす（ミュート中は鳴らない）。最初に届いたデータでは鳴らさない */
function useSoundCues(view: PlayerView | null): void {
  const prev = useRef<{ key: string; phase: string; smuggle: number } | null>(null);
  useEffect(() => {
    if (!view) return;
    const g = view.game;
    const phase = "phase" in g ? g.phase : g.screen === "final" ? (g.winners.length > 0 ? "announced" : "waiting") : "";
    const now = { key: g.screen, phase, smuggle: g.screen === "game2" ? (g.lastSmuggle?.no ?? 0) : 0 };
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    if (before.key !== now.key) return playSound("transition");
    if (now.smuggle > before.smuggle) return playSound("alert");
    if (before.phase === now.phase) return;
    if (now.phase === "voting") playSound("voteOpen");
    else if (["result", "finished", "announced"].includes(now.phase)) playSound("reveal");
  }, [view]);
}
