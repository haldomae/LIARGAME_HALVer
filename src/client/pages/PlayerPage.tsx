// プレイヤー画面（デザイン：ANALOG NOIR / HAL GAMING TOMOE）
// 接続・ログイン情報の保存・送るコマンドはデバッグ用画面のときと同じ。見た目だけを差し替えている
import { useCallback, useEffect, useState } from "react";
import type { Command } from "../../shared/commands";
import { GRADE_LABELS } from "../../shared/scoring";
import type { MedalEntry, PlayerView, ScreenView } from "../../shared/views";
import { useGameConnection } from "../lib/connection";
import { load, save } from "../lib/storage";
import { FinalScreen } from "../player/FinalScreen";
import { Banner, FooterNav, Notice, NoirModal, NoirShell, ParticipantStrip, TopBar } from "../player/components";
import { Game1Screen } from "../player/Game1Screen";
import { Game2Screen } from "../player/Game2Screen";
import { Game3Screen } from "../player/Game3Screen";
import { LoginScreen } from "../player/LoginScreen";
import { MedalCoin, type CoinTone } from "../player/MedalCoin";
import { SpectatorView } from "../player/SpectatorView";
import { TimerStrip } from "../player/TimerStrip";
import { WaitingScreen } from "../player/WaitingScreen";

const ID_KEY = "liargame.playerId";

export function PlayerPage() {
  const [userId, setUserId] = useState<string | null>(() => load(ID_KEY));
  const conn = useGameConnection<PlayerView>(userId ? { role: "player", id: userId } : null);
  const [panel, setPanel] = useState<"medals" | "rules" | null>(null);
  // 観戦モード：開いている間だけ、中継画面と同じ公開データを受け取る接続を作る
  const [spectating, setSpectating] = useState(false);
  const live = useGameConnection<ScreenView>(userId && spectating ? { role: "spectator", id: userId } : null);
  const closePanel = useCallback(() => setPanel(null), []);
  useSafeAreaViewport();

  const logout = () => {
    save(ID_KEY, null);
    setUserId(null);
    setPanel(null);
    setSpectating(false);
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
      {view && spectating ? (
        <>
          <button type="button" className="nr-live-btn" onClick={() => setSpectating(false)}>
            ← 参加者画面に戻る
          </button>
          {/* 少数決の投票が始まったら、観戦中でも投票できることを知らせる */}
          {view.game.screen === "game3" && view.game.phase === "voting" && view.game.myAnswer === null && (
            <div className="nr-live-banner">
              <Banner tone="win" title="少数決の投票が始まりました" sub={view.me.status === "eliminated" ? "敗退した人も投票できます" : "参加者画面に戻って投票してください"} />
              <button type="button" className="nr-live-btn" onClick={() => setSpectating(false)}>
                投票する
              </button>
            </div>
          )}
          <SpectatorView view={live.view} status={live.status} clockOffset={live.clockOffset} />
        </>
      ) : view ? (
        <>
          {view.timer && <TimerStrip timer={view.timer} clockOffset={conn.clockOffset} />}
          <GameArea view={view} send={conn.send} />
          {view.mission && (
            // 自分のミッションは自分にだけ届く。他の人には見えない
            <details className="nr-mission">
              <summary>
                <span className="nr-label">シークレットミッション</span>
                <span className={`nr-mission-state ${view.mission.achieved ? "is-done" : ""}`}>{view.mission.achieved ? "達成" : "挑戦中"}</span>
              </summary>
              <p className="nr-mission-title">{view.mission.title}</p>
              <p className="nr-text">{view.mission.detail}</p>
              <p className="nr-hint">
                {view.mission.achieved
                  ? view.mission.published
                    ? "達成が中継画面で発表されました"
                    : "達成を確認しました。発表をお待ちください"
                  : "達成したら運営に声をかけてください。他の人には内容を教えないでください"}
              </p>
            </details>
          )}
          <button type="button" className="nr-live-btn" onClick={() => setSpectating(true)}>
            {view.me.status === "eliminated" ? "中継（HGT LIVE）を見る" : "観戦モード（HGT LIVE）"}
          </button>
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
              <MedalCoin tone="gold" size={52} label="メダルを回す" />
              <span className="nr-label nr-medal-total-coin">{view.score ? "あなたの得点" : "有効なメダルの合計"}</span>
              <span className="nr-medal-total-no">
                {view.score ? view.score.total : view.medals.filter((m) => m.valid).reduce((a, m) => a + m.count, 0)}
                <small>{view.score ? "点" : "枚"}</small>
              </span>
              {view.score && (
                <span className="nr-medal-breakdown">
                  メダル {view.score.base}
                  {view.score.bonus > 0 && `＋交換ボーナス ${view.score.bonus}`}
                  {view.score.mission > 0 && `＋ミッション ${view.score.mission}`}
                </span>
              )}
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
                  <MedalCoin tone={coinTone(m)} size={40} label={m.valid ? `${m.ownerName}のメダルを回す` : `${m.ownerName}のメダル（無効）`} />
                  <span className="nr-medal-name">
                    {m.ownerName}
                    <small>のメダル</small>
                    {m.grade && m.valid && (
                      <span className={`nr-grade is-${m.grade}`}>
                        {GRADE_LABELS[m.grade]}・{m.value}点
                      </span>
                    )}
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

/** メダルの色：枚数制では有効はすべてゴールド。ポイント制ではグレードの色 */
function coinTone(m: MedalEntry): CoinTone {
  if (!m.valid) return "invalid";
  return m.grade && m.grade !== "invalid" ? m.grade : "gold";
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
