// 投影用画面（会場の中継）。1920×1080 を基準に、どの解像度でも縦横比を保って拡大・縮小する
// プレイ中の参加者だけでなく、敗退者・観戦者・運営も楽しめるように演出する
// 表示するのはサーバーから届いた「投影用の画面データ」だけ（締切前の投票内容などは届かない）
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { FinalScreenView } from "../../shared/final";
import type { Game1Phase, Game1ScreenRoom, Game1ScreenView } from "../../shared/games/game1";
import type { Game2Phase, Game2ScreenView } from "../../shared/games/game2";
import type { Game3Phase, Game3ScreenView } from "../../shared/games/game3";
import type { ScreenView } from "../../shared/views";
import { SingleInputLogin } from "../components/Common";
import { Game2Board } from "../components/Game2Board";
import { useGameConnection, type ConnectionStatus } from "../lib/connection";
import { load, save } from "../lib/storage";
import { NoiseLayer } from "../player/NoiseLayer";
import { Corners, HgtEmblem, HgtLogo, Lotus } from "../player/Ornament";
import "../player/noir.css";
import "../screen/broadcast.css";

const KEY_KEY = "liargame.adminKey";
const pad2 = (n: number) => String(n).padStart(2, "0");
const ROMAN = ["I", "II", "III"] as const;

export function ScreenPage() {
  const [key, setKey] = useState<string | null>(() => load(KEY_KEY));
  const conn = useGameConnection<ScreenView>(key ? { role: "screen", key } : null);
  if (!key || conn.rejected) {
    return <SingleInputLogin title="投影用画面" label="管理キー" error={conn.rejected ? "管理キーが違います" : null} onSubmit={(k) => (save(KEY_KEY, k), setKey(k))} />;
  }
  const view = conn.view;
  return (
    <div className="noir bc">
      <NoiseLayer />
      <div className="bc-stage">
        <Corners />
        {view ? <Broadcast view={view} status={conn.status} /> : <BcFrame title="" status={conn.status} body={<BcCenterNotice title="接続しています…" />} />}
      </div>
    </div>
  );
}

function Broadcast({ view, status }: { view: ScreenView; status: ConnectionStatus }) {
  const game = view.game;
  switch (game.screen) {
    case "waiting":
      return <BcFrame title="" status={status} body={<BcWaiting view={view} />} />;
    case "game1":
      return <BcFrame title="英雄ゲーム" status={status} badge={GAME1_LABEL[game.phase]} live={game.phase === "voting"} turn={game.turn} body={<BcGame1 game={game} />} />;
    case "game2":
      return <BcFrame title="密輸ゲーム" status={status} badge={GAME2_LABEL[game.phase]} live={game.phase === "playing"} body={<BcGame2 game={game} />} />;
    case "game3":
      return (
        <BcFrame
          title="少数決"
          status={status}
          badge={GAME3_LABEL[game.phase]}
          live={game.phase === "voting"}
          turn={game.turn}
          totalTurns={game.totalTurns}
          body={<BcGame3 game={game} />}
        />
      );
    case "final":
      return <BcFrame title="最終結果" status={status} badge={game.winners.length > 0 ? "発表" : "まもなく発表"} live={game.winners.length > 0} body={<BcFinal game={game} />} />;
  }
}

const GAME1_LABEL: Record<Game1Phase, string> = { setup: "準備中", voting: "投票受付中", result: "結果発表", finished: "勝者確定" };
const GAME2_LABEL: Record<Game2Phase, string> = { setup: "準備中", playing: "進行中", finished: "決着" };
const GAME3_LABEL: Record<Game3Phase, string> = {
  setup: "準備中",
  question: "質問を作成中",
  voting: "投票受付中",
  closed: "投票締切",
  result: "結果発表",
  finished: "ゲーム終了",
};
const STATUS_LABEL: Record<ConnectionStatus, string> = { open: "接続済み", connecting: "接続中", reconnecting: "再接続中" };

/** 共通の枠：上部（ロゴ・ゲーム名・状態・ターン）、本文、下部 */
function BcFrame(props: { title: string; status: ConnectionStatus; badge?: string; live?: boolean; turn?: number; totalTurns?: number; body: ReactNode }) {
  return (
    <>
      <div className="bc-head">
        <HgtLogo />
        <h1 className="bc-title">{props.title}</h1>
        <div className="bc-head-side">
          {props.badge && (
            <span className={`bc-badge ${props.live ? "is-live" : ""}`}>
              <span className="nr-dot" />
              {props.badge}
            </span>
          )}
          {!!props.turn && (
            <span className="bc-turn">
              <span className="bc-turn-label">ターン</span>
              <span className="bc-turn-no">{pad2(props.turn)}</span>
              {!!props.totalTurns && <span className="bc-turn-total">/ {pad2(props.totalTurns)}</span>}
            </span>
          )}
        </div>
      </div>
      <div className="bc-body">{props.body}</div>
      <div className="bc-foot">
        <span>HAL GAMING TOMOE</span>
        <span className={`bc-conn is-${props.status}`}>
          <span className="nr-dot" />
          {STATUS_LABEL[props.status]}
        </span>
      </div>
    </>
  );
}

function BcCenterNotice({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="bc-center">
      <Lotus className="bc-center-lotus" />
      <p className="bc-center-title">{title}</p>
      {sub && <p className="bc-center-sub">{sub}</p>}
    </div>
  );
}

/** 0 から値まで数字を動かす（結果発表の演出）。key が変わるとやり直す */
function useRevealNumber(value: number, ms = 1400): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

// ---------- 待機 ----------

function BcWaiting({ view }: { view: ScreenView }) {
  const top = view.medalRanking.slice(0, 10);
  return (
    <div className="bc-waiting">
      <div className="bc-waiting-emblem">
        <HgtEmblem />
        <p className="bc-waiting-msg">次のゲームまでお待ちください</p>
      </div>
      <div className="bc-panel bc-medal-rank">
        <h2 className="bc-panel-title">有効メダル ランキング</h2>
        {top.length === 0 ? (
          <p className="bc-empty">まだデータがありません</p>
        ) : (
          <ol className="bc-rank-list">
            {top.map((r, i) => (
              <li key={r.userId} className="bc-rank-row" style={{ "--i": i } as CSSProperties}>
                <span className="bc-rank-no">{pad2(i + 1)}</span>
                <span className="bc-rank-name">{r.name}</span>
                <span className="bc-leader" />
                <span className="bc-rank-val">
                  {r.validCount}
                  <small>枚</small>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

// ---------- 英雄ゲーム ----------

function BcGame1({ game }: { game: Game1ScreenView }) {
  return (
    <div className="bc-g1">
      <div className="bc-subhead">
        <h2>全室投票状況</h2>
        <span>{game.winnersPerRoom > 0 ? `勝ち残り 各部屋 ${game.winnersPerRoom} 名・累計得票の多い順` : "累計得票の多い順"}</span>
      </div>
      <div className="bc-rooms">
        {game.rooms.map((room) => (
          <BcRoom key={room.no} room={room} phase={game.phase} revealKey={`${game.turn}-${game.phase}`} />
        ))}
      </div>
    </div>
  );
}

function BcRoom({ room, phase, revealKey }: { room: Game1ScreenRoom; phase: Game1Phase; revealKey: string }) {
  const n = room.ranking.length;
  const cols = n > 12 ? 2 : 1;
  const rows = Math.max(1, Math.ceil(n / cols));
  const p = room.progress;
  const ratio = p && p.total > 0 ? p.voted / p.total : 0;
  const reveal = phase === "result";
  return (
    <div className={`bc-panel bc-room ${phase === "finished" ? "is-finished" : ""}`}>
      <div className="bc-room-head">
        <span className="bc-room-no">{ROMAN[room.no]}</span>
        <div className="bc-room-name">
          <h3>{room.name}</h3>
          <span>{p ? (p.voted === p.total && p.total > 0 ? "投票完了" : "投票受付中") : `${n} 名`}</span>
        </div>
        {p && <ProgressRing ratio={ratio} />}
      </div>
      {p && (
        <p className="bc-room-progress">
          <span className="bc-room-progress-label">投票済み</span>
          <b>{p.voted}</b>
          <span className="bc-room-progress-total">/ {p.total} 名</span>
        </p>
      )}
      <div className="bc-room-rank-head">
        <span>得票ランキング</span>
        <span>{phase === "voting" ? "前ターンまでの累計" : "累計"}</span>
      </div>
      {n === 0 ? (
        <p className="bc-empty">参加者がいません</p>
      ) : (
        <ol key={revealKey} className={`bc-room-rank ${reveal ? "is-reveal" : ""}`} style={{ "--cols": cols, "--rows": rows } as CSSProperties}>
          {room.ranking.map((r, i) => (
            // 結果発表では下位から順に表示する
            <li key={r.id} className={`bc-room-row ${r.winner ? "is-winner" : ""}`} style={{ "--d": n - 1 - i } as CSSProperties}>
              <span className="bc-rank-no">{pad2(r.rank)}</span>
              <span className="bc-rank-name">
                {r.name}
                {r.winner && <small className="bc-tag">勝ち残り</small>}
              </span>
              <span className="bc-leader" />
              <span className="bc-rank-val">
                {r.total}
                <small>票</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ProgressRing({ ratio }: { ratio: number }) {
  const c = 2 * Math.PI * 42;
  return (
    <svg className="bc-ring" viewBox="0 0 100 100" aria-label={`${Math.round(ratio * 100)}%`}>
      <circle cx="50" cy="50" r="42" className="bc-ring-bg" />
      <circle cx="50" cy="50" r="42" className="bc-ring-fg" strokeDasharray={`${c * ratio} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y="50" className="bc-ring-text">
        {Math.round(ratio * 100)}
        <tspan className="bc-ring-pct">%</tspan>
      </text>
    </svg>
  );
}

// ---------- 密輸ゲーム ----------

function BcGame2({ game }: { game: Game2ScreenView }) {
  return (
    <div className="bc-g2">
      <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} />
      <div className="bc-g2-members">
        {game.groups.map((g) => (
          <p key={g.no}>
            <span className="bc-g2-members-label">{g.name}</span>
            {g.members.map((m) => m.name).join("・") || "メンバー未定"}
          </p>
        ))}
      </div>
    </div>
  );
}

// ---------- 少数決 ----------

function BcGame3({ game }: { game: Game3ScreenView }) {
  const r = game.result;
  const showResult = r && (game.phase === "result" || game.phase === "finished");
  return (
    <div className="bc-g3">
      <p className="bc-g3-owner">
        <span>オーナー</span>
        {game.ownerName ?? "未定"}
      </p>
      {game.question ? (
        <div className="bc-question">
          <span className="bc-question-label">
            質問
            <b>{pad2(game.turn)}</b>
          </span>
          <p>{game.question}</p>
        </div>
      ) : (
        game.phase !== "finished" && <BcCenterNotice title={game.phase === "setup" ? "まもなく始まります" : "オーナーが質問を考えています…"} />
      )}

      {(game.phase === "voting" || game.phase === "closed") && game.progress && (
        <div className="bc-g3-progress">
          <p className="bc-g3-progress-label">{game.phase === "closed" ? "投票締切 ― まもなく結果発表" : "投票受付中"}</p>
          <p className="bc-g3-progress-no">
            <b>{game.progress.answered}</b>
            <span>/ {game.progress.total} 名 投票済み</span>
          </p>
          <div className="bc-g3-bar">
            <div style={{ width: `${game.progress.total > 0 ? (game.progress.answered / game.progress.total) * 100 : 0}%` }} />
          </div>
        </div>
      )}

      {showResult && r && !game.survivorNames && <BcGame3Result key={r.turn} result={r} />}

      {game.survivorNames && (
        <div className="bc-survivors">
          <p className="bc-survivors-title">勝ち残り</p>
          <ul>
            {game.survivorNames.map((name, i) => (
              <li key={name} style={{ "--i": i } as CSSProperties}>
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function BcGame3Result({ result }: { result: NonNullable<Game3ScreenView["result"]> }) {
  const yes = useRevealNumber(result.yes);
  const no = useRevealNumber(result.no);
  const minority = result.majority === null ? null : result.majority === "yes" ? "no" : "yes";
  return (
    <div className="bc-g3-result">
      <div className="bc-tally">
        {(["yes", "no"] as const).map((a) => (
          <div key={a} className={`bc-tally-cell ${minority === a ? "is-minority" : ""} ${minority && minority !== a ? "is-majority" : ""}`}>
            {minority === a && <span className="bc-stamp">少数派</span>}
            <div className="bc-tally-answer">
              <small>{a === "yes" ? "はい" : "いいえ"}</small>
              {a === "yes" ? "YES" : "NO"}
            </div>
            <div className="bc-tally-count">
              {a === "yes" ? yes : no}
              <small>票</small>
            </div>
          </div>
        ))}
      </div>
      <p className="bc-verdict">{minority ? `少数派は「${minority === "yes" ? "YES" : "NO"}」` : "同数のため、このターンは無効"}</p>
      {result.eliminatedNames.length > 0 && (
        <p className="bc-eliminated">
          <span>このターンの敗退</span>
          {result.eliminatedNames.join("・")}
        </p>
      )}
    </div>
  );
}

// ---------- 最終結果 ----------

function BcFinal({ game }: { game: FinalScreenView }) {
  if (game.winners.length === 0) return <BcCenterNotice title="まもなく発表します" />;
  return (
    <div className="bc-final" key={game.winners.map((w) => w.id).join(",")}>
      <Lotus className="bc-final-lotus" />
      <p className="bc-final-title">勝者</p>
      <ol className={`bc-final-list ${game.winners.length > 3 ? "is-many" : ""}`}>
        {game.winners.map((w, i) => (
          <li key={w.id} style={{ "--i": i } as CSSProperties}>
            <span className="bc-final-name">{w.name}</span>
            <span className="bc-final-medal">
              有効なメダル <b>{w.validCount}</b> 枚
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
