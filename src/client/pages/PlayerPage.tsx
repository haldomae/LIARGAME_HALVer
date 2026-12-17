// プレイヤー画面（デザイン：ANALOG NOIR / HAL GAMING TOMOE）
// 接続・ログイン情報の保存・送るコマンドはデバッグ用画面のときと同じ。見た目だけを差し替えている
import { useCallback, useEffect, useRef, useState } from "react";
import type { Command } from "../../shared/commands";
import { GRADE_LABELS } from "../../shared/scoring";
import { setMoneyFormat } from "../../shared/money";
import type { MedalEntry, PlayerView } from "../../shared/views";
import { useGameConnection } from "../lib/connection";
import type { LoginResponse } from "../../shared/protocol";
import { load, save } from "../lib/storage";
import { FinalScreen } from "../player/FinalScreen";
import { BottomDock, Notice, NoirModal, NoirShell, TopBar } from "../player/components";
import { Game1Screen } from "../player/Game1Screen";
import { Game2Screen } from "../player/Game2Screen";
import { Game3Screen } from "../player/Game3Screen";
import { LoginScreen } from "../player/LoginScreen";
import { MedalCoin, type CoinTone } from "../player/MedalCoin";
import { TimerStrip } from "../player/TimerStrip";
import { WaitingScreen } from "../player/WaitingScreen";

/** ログインで受け取ったトークン（パスワードそのものは保存しない） */
const TOKEN_KEY = "liargame.session";
/** 以前の方式（参加者IDだけでログイン）で保存していた値。読み込み時に消す */
const OLD_ID_KEY = "liargame.playerId";

export function PlayerPage() {
  const [token, setToken] = useState<string | null>(() => {
    save(OLD_ID_KEY, null);
    return load(TOKEN_KEY);
  });
  const conn = useGameConnection<PlayerView>(token ? { role: "player", token } : null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [panel, setPanel] = useState<"medals" | "rules" | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  useSafeAreaViewport();
  const view = conn.view;
  // 金額の表示形式（管理画面の設定）。描画の前に切り替える
  setMoneyFormat(view?.money);
  const eliminated = view?.me.status === "eliminated";
  const flash = useEliminationFlash(view ? view.me : null);

  const logout = () => {
    if (token) void fetch("/api/logout", { method: "POST", body: JSON.stringify({ token }) }).catch(() => undefined);
    save(TOKEN_KEY, null);
    setToken(null);
    setPanel(null);
  };

  if (!token || conn.rejected) {
    const error =
      loginError ??
      (conn.rejected === "deleted"
        ? "アカウントが削除されました。運営に確認してください"
        : conn.rejected === "bad_session"
          ? "ログインの有効期限が切れました。もう一度パスワードを入力してください"
          : null);
    return (
      <LoginScreen
        error={error}
        busy={loggingIn}
        onSubmit={async (password) => {
          setLoggingIn(true);
          setLoginError(null);
          const result = await login(password);
          setLoggingIn(false);
          if (!result.ok) return setLoginError(result.error);
          save(TOKEN_KEY, result.token);
          setToken(result.token);
        }}
      />
    );
  }

  return (
    <NoirShell
      out={eliminated}
      top={<TopBar status={conn.status} />}
      // メダル確認・ルール確認は画面の下に固定する（スクロールせずに開ける）
      dock={
        view && (
          <BottomDock
            medals={view.medalSummary}
            onMedals={() => setPanel("medals")}
            onRules={hasRules(view) ? () => setPanel("rules") : undefined}
          />
        )
      }
      footer={
        <button type="button" className="nr-logout" onClick={logout}>
          ログアウト
        </button>
      }
      toast={conn.error}
    >
      {flash && <EliminatedFlash />}
      {view ? (
        <>
          <ParticipantCard view={view} />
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
            // 保有枚数は上に固定し、一覧だけをスクロールする。有効なメダルは敗退後もゴールドで表示する
            <div className="nr-medal-total">
              <MedalCoin tone="gold" size={52} label="メダルを回す" />
              <span className="nr-label nr-medal-total-coin">{view.score ? "あなたの得点" : "有効なメダル"}</span>
              <span className="nr-medal-total-no">
                {view.score ? view.score.total : view.medalSummary.validCount}
                <small>{view.score ? "点" : "枚"}</small>
              </span>
              {view.score ? (
                <span className="nr-medal-breakdown">
                  メダル {view.score.base}
                  {view.score.bonus > 0 && `＋交換ボーナス ${view.score.bonus}`}
                </span>
              ) : (
                <span className="nr-medal-breakdown">
                  {view.medalSummary.pointsPerMedal !== null && `${view.medalSummary.score.toLocaleString("ja-JP")} ポイント（1枚 ${view.medalSummary.pointsPerMedal} ポイント）`}
                  {view.medalSummary.invalidCount > 0 && `・無効 ${view.medalSummary.invalidCount} 枚`}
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
          <p className="nr-modal-note">
            メダルの受け渡しは、紙のチケットを運営に提出して行います。勝ち残った人名義のメダルが有効で、敗退した人名義のメダルは無効になります。
          </p>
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

/**
 * 敗退に変わった瞬間だけ true になる（数秒の演出用）。最初の表示（すでに敗退している）では出さない。
 * 運営が敗退を取り消せば status が active に戻り、通常の画面に戻る
 */
/**
 * 敗退の演出を、1回の敗退につき1回だけ出す（再読み込み・再接続では繰り返さない）。
 * 画面を閉じている間に敗退が確定した場合も、次に開いたときに1回だけ出す。
 * どの敗退を見たかは端末に保存する（運営が取り消して、また敗退したときは、もう一度出す）
 */
function useEliminationFlash(me: PlayerView["me"] | null): boolean {
  const [flash, setFlash] = useState(false);
  const key = me ? `liargame.elimSeen.${me.id}` : null;
  const mark = me?.status === "eliminated" ? `${me.eliminatedIn ?? "manual"}` : null;
  useEffect(() => {
    if (!key) return;
    if (mark === null) {
      // 勝ち残りに戻ったら、次の敗退でまた演出を出せるようにする
      save(key, null);
      setFlash(false);
      return;
    }
    if (load(key) === mark) return;
    save(key, mark);
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 2600);
    return () => clearTimeout(t);
  }, [key, mark]);
  return flash;
}

/** 参加者の情報：名前・勝ち残り／敗退・今のゲームでの所属 */
function ParticipantCard({ view }: { view: PlayerView }) {
  const out = view.me.status === "eliminated";
  const where = affiliation(view);
  return (
    <section className={`nr-me ${out ? "is-out" : ""}`} aria-label="参加者情報">
      <div className="nr-me-main">
        <p className="nr-me-name">{view.me.name}</p>
        <p className="nr-me-sub">
          <span>ID {view.me.id}</span>
          {where && (
            <span>
              {where.label} <b>{where.value}</b>
            </span>
          )}
        </p>
      </div>
      <p className={`nr-me-status ${out ? "is-out" : "is-alive"}`} role="status">
        <span className="nr-me-status-en">{out ? "ELIMINATED" : "SURVIVING"}</span>
        <span className="nr-me-status-ja">{out ? "敗退" : "勝ち残り"}</span>
      </p>
    </section>
  );
}

/** 今のゲームでの所属（部屋・グループ） */
function affiliation(view: PlayerView): { label: string; value: string } | null {
  const g = view.game;
  if (g.screen === "game1") return g.myRoomName ? { label: "部屋", value: g.myRoomName } : null;
  if (g.screen === "game2") return { label: "グループ", value: g.myGroup === null ? "なし" : (g.groups[g.myGroup]?.name ?? "-") };
  return null;
}

/** 敗退が確定した瞬間の演出（短いフェード。操作は妨げない） */
function EliminatedFlash() {
  return (
    <div className="nr-out-flash" aria-hidden="true">
      <span className="nr-out-flash-en">ELIMINATED</span>
      <span className="nr-out-flash-ja">敗退</span>
    </div>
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
      return <WaitingScreen notice={view.notice} />;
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

/** パスワードでログインし、トークンを受け取る */
async function login(password: string): Promise<LoginResponse> {
  try {
    const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    const body = (await res.json()) as LoginResponse;
    return body && typeof body === "object" ? body : { ok: false, error: "ログインできませんでした" };
  } catch {
    return { ok: false, error: "通信できませんでした。電波の良い場所で、もう一度お試しください" };
  }
}
