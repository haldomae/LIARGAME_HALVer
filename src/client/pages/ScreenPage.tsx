// 投影用画面（会場の中継）。1920×1080 を基準に、どの解像度でも縦横比を保って拡大・縮小する
// プレイ中の参加者だけでなく、敗退者・観戦者・運営も楽しめるように演出する
// 表示するのはサーバーから届いた「投影用の画面データ」だけ（締切前の投票内容などは届かない）
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { FinalScreenView } from "../../shared/final";
import type { Game1Phase, Game1RankEntry, Game1ScreenRoom, Game1ScreenView } from "../../shared/games/game1";
import type { Game2Phase, Game2ScreenView } from "../../shared/games/game2";
import { voidReason, type Game3Phase, type Game3ScreenView } from "../../shared/games/game3";
import type { ScreenView } from "../../shared/views";
import { Game2Board } from "../components/Game2Board";
import { useGameConnection, type ConnectionStatus } from "../lib/connection";
import { load, save } from "../lib/storage";
import { LoginScreen } from "../player/LoginScreen";
import { NoiseLayer } from "../player/NoiseLayer";
import { Corners, HgtEmblem, HgtLogo, Lotus } from "../player/Ornament";
import "../player/noir.css";
import "../screen/broadcast.css";

/** 中継画面のキー（会場モニター用。管理キーとは別に保存する） */
const KEY_KEY = "liargame.screenKey";
const pad2 = (n: number) => String(n).padStart(2, "0");
const ROMAN = ["I", "II", "III"] as const;

export function ScreenPage() {
  const [key, setKey] = useState<string | null>(() => load(KEY_KEY));
  const conn = useGameConnection<ScreenView>(key ? { role: "screen", key } : null);
  if (!key || conn.rejected) {
    // 会場に映る画面なので、キーは伏せ字で入力する。会場モニターには管理キーではなく中継画面専用のキー（SCREEN_KEY）を使う
    return (
      <LoginScreen
        field={{ label: "中継画面キー", placeholder: "中継画面キーを入力", submit: "表示する", secret: true }}
        error={conn.rejected ? "中継画面キーが違います" : null}
        onSubmit={(k) => (save(KEY_KEY, k), setKey(k))}
      />
    );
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
      return (
        <BcFrame
          title="英雄ゲーム"
          status={status}
          badge={game.phase === "finished" && !game.announced ? "まもなく発表" : GAME1_LABEL[game.phase]}
          live={game.phase === "voting" || (game.phase === "finished" && game.announced)}
          turn={game.turn}
          body={<BcGame1 game={game} />}
        />
      );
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
      return <BcFrame title="最終結果" status={status} badge={game.revealed.length > 0 ? "発表" : "まもなく発表"} live={game.revealed.length > 0} body={<BcFinal game={game} />} />;
  }
}

const GAME1_LABEL: Record<Game1Phase, string> = { setup: "準備中", voting: "投票受付中", result: "結果発表", finished: "勝者発表" };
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
  const top = view.medalRanking?.entries.slice(0, 10) ?? [];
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
                <span className="bc-rank-no">{pad2(r.rank)}</span>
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

/** 1部屋の人数がこれ以下なら、3部屋を並べて表示する。超えるときは1部屋ずつ切り替える */
const G1_SIDE_BY_SIDE_MAX = 10;
/** 1部屋ずつ表示するときの自動切り替えの間隔 */
const G1_ROTATE_MS = { result: 16000, voting: 12000 } as const;

function BcGame1({ game }: { game: Game1ScreenView }) {
  if (game.phase === "setup" || game.phase === "voting") return <BcGame1Voting game={game} />;
  const rooms = game.rooms.filter((r) => r.ranking.length > 0);
  if (rooms.length === 0) return <BcCenterNotice title="参加者がいません" />;
  const winnersNote = game.winnersPerRoom > 0 ? `勝ち残り 各部屋 ${game.winnersPerRoom} 名` : "";
  // 勝者は確定していても、運営が発表するまでは届かない
  if (game.phase === "finished" && !game.announced) return <BcCenterNotice title="まもなく発表します" sub={winnersNote || undefined} />;
  if (Math.max(...rooms.map((r) => r.ranking.length)) <= G1_SIDE_BY_SIDE_MAX) {
    return (
      <div className="bc-g1">
        <div className="bc-subhead">
          <h2>{game.phase === "finished" ? "勝ち残り確定" : "得票ランキング"}</h2>
          <span>{[winnersNote, "累計得票の多い順"].filter(Boolean).join("・")}</span>
        </div>
        <div className="bc-rooms">
          {rooms.map((room) => (
            <BcRoom key={room.no} room={room} phase={game.phase} revealKey={`${game.turn}-${game.phase}`} />
          ))}
        </div>
      </div>
    );
  }
  return <BcRoomCarousel rooms={rooms} phase={game.phase} turn={game.turn} note={winnersNote} intervalMs={G1_ROTATE_MS.result} />;
}

/** 投票受付中：3部屋の進み具合を大きく。2ターン目以降は、前ターンまでの順位を1部屋ずつ切り替えて下に出す */
function BcGame1Voting({ game }: { game: Game1ScreenView }) {
  const rooms = game.rooms.filter((r) => r.ranking.length > 0);
  if (game.phase === "setup" && game.turn === 0) return <BcCenterNotice title="まもなく投票が始まります" />;
  // 1ターン目は全員0票なので順位は出さない
  const withRanking = game.turn >= 2 && rooms.length > 0;
  const voted = rooms.reduce((a, r) => a + (r.progress?.voted ?? 0), 0);
  const all = rooms.reduce((a, r) => a + (r.progress?.total ?? r.ranking.length), 0);
  return (
    <div className={`bc-g1 bc-g1-voting ${withRanking ? "has-ranking" : ""}`}>
      <div className="bc-subhead">
        <h2>{game.phase === "setup" ? "まもなく投票が始まります" : "投票の進み具合"}</h2>
        {game.phase === "voting" && (
          <span className="bc-g1-overall">
            全体 <b>{voted}</b> / {all} 名 投票済み<em>{all > 0 ? Math.round((voted / all) * 100) : 0}%</em>
          </span>
        )}
      </div>
      <div className="bc-progress-rooms">
        {rooms.map((room) => {
          const p = room.progress;
          const total = p?.total ?? room.ranking.length;
          const done = p?.voted ?? 0;
          const ratio = total > 0 ? done / total : 0;
          return (
            <div key={room.no} className={`bc-panel bc-progress ${p && done === total && total > 0 ? "is-done" : ""}`}>
              <div className="bc-progress-title">
                <span className="bc-room-no">{ROMAN[room.no]}</span>
                <h3>{room.name}</h3>
                <span className="bc-progress-state">{!p ? "受付前" : done === total && total > 0 ? "投票完了" : "受付中"}</span>
              </div>
              <div className="bc-progress-main">
                {!withRanking && <ProgressRing ratio={ratio} />}
                <div className="bc-progress-nums">
                  <span className="bc-progress-label">投票済み</span>
                  <span className="bc-progress-count">
                    <b>{done}</b>
                    <span>/ {total} 名</span>
                  </span>
                  <span className="bc-progress-pct">
                    進捗率 <b>{Math.round(ratio * 100)}</b>%
                  </span>
                </div>
              </div>
              {withRanking && (
                <div className="bc-progress-bar" aria-hidden="true">
                  <span style={{ width: `${ratio * 100}%` }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {withRanking && <BcRoomCarousel rooms={rooms} phase={game.phase} turn={game.turn} note="前ターンまでの累計" intervalMs={G1_ROTATE_MS.voting} compact />}
    </div>
  );
}

/**
 * 1部屋ずつ切り替えて順位を表示する。自動で切り替わり、手動の切り替え・一時停止もできる
 * 操作：画面の「部屋」ボタン・一時停止ボタン、またはキーボード（← → / 1〜3 / Space）
 */
function BcRoomCarousel(props: { rooms: Game1ScreenRoom[]; phase: Game1Phase; turn: number; note: string; intervalMs: number; compact?: boolean }) {
  const { rooms, phase } = props;
  const count = rooms.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // 手動で切り替えたり再開したりしたら、自動切り替えの時間を数え直す
  const [cycle, setCycle] = useState(0);
  const current = Math.min(index, count - 1);
  const go = (i: number) => {
    setIndex(((i % count) + count) % count);
    setCycle((c) => c + 1);
  };
  const togglePause = () => {
    setPaused((p) => !p);
    setCycle((c) => c + 1);
  };
  // 進行が変わったら（結果発表・勝者確定・次のターン）最初の部屋から
  useEffect(() => {
    setIndex(0);
    setCycle((c) => c + 1);
  }, [phase, props.turn]);
  useEffect(() => {
    if (paused || count <= 1) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), props.intervalMs);
    return () => clearTimeout(t);
  }, [current, paused, count, props.intervalMs, cycle]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
      else if (e.key === " " || e.key.toLowerCase() === "p") {
        e.preventDefault();
        togglePause();
      } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= count) go(Number(e.key) - 1);
      else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const room = rooms[current]!;
  const reveal = phase === "result";
  return (
    <div className={`bc-carousel ${props.compact ? "is-compact" : ""}`}>
      <div className="bc-carousel-head">
        <span className="bc-room-no">{ROMAN[room.no]}</span>
        <h3 className="bc-carousel-name">{room.name}</h3>
        <span className="bc-carousel-meta">
          {room.ranking.length} 名{props.note && `・${props.note}`}
          {phase === "finished" && <b className="bc-carousel-fixed">勝ち残り確定</b>}
        </span>
        <div className="bc-carousel-ctrl">
          {rooms.map((r, i) => (
            <button key={r.no} type="button" className={`bc-carousel-tab ${i === current ? "is-active" : ""}`} onClick={() => go(i)} aria-pressed={i === current}>
              {r.name}
              {i === current && !paused && count > 1 && <span key={cycle} className="bc-carousel-timer" style={{ animationDuration: `${props.intervalMs}ms` }} />}
            </button>
          ))}
          {count > 1 && (
            <button type="button" className={`bc-carousel-pause ${paused ? "is-paused" : ""}`} onClick={togglePause} title="Space キーでも一時停止・再開できます。← → で部屋を切り替え">
              {paused ? "▶ 再開" : "Ⅱ 一時停止"}
            </button>
          )}
        </div>
      </div>
      <BcRankList key={`${room.no}-${cycle}-${phase}`} ranking={room.ranking} reveal={reveal} finished={phase === "finished"} maxRows={props.compact ? 12 : 17} />
    </div>
  );
}

/** 順位の一覧。人数が多いときは列を分ける（34人なら 17人ずつ 2列）。結果発表では下位から順に表示する */
function BcRankList({ ranking, reveal, finished, maxRows }: { ranking: Game1RankEntry[]; reveal: boolean; finished: boolean; maxRows: number }) {
  const n = ranking.length;
  const cols = Math.max(1, Math.ceil(n / maxRows));
  const rows = Math.max(1, Math.ceil(n / cols));
  return (
    <ol className={`bc-big-rank ${reveal ? "is-reveal" : ""} ${finished ? "is-finished" : ""}`} style={{ "--cols": cols, "--rows": rows } as CSSProperties}>
      {ranking.map((r, i) => (
        <li key={r.id} className={`bc-big-row ${r.winner ? "is-winner" : ""}`} style={{ "--d": reveal ? n - 1 - i : Math.floor(i / 4) } as CSSProperties}>
          <span className="bc-rank-no">{pad2(r.rank)}</span>
          <span className="bc-rank-name">{r.name}</span>
          {r.winner && <small className="bc-tag">勝ち残り</small>}
          <span className="bc-leader" />
          <span className="bc-rank-val">
            {r.total}
            <small>票</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

function BcRoom({ room, phase, revealKey }: { room: Game1ScreenRoom; phase: Game1Phase; revealKey: string }) {
  const n = room.ranking.length;
  return (
    <div className={`bc-panel bc-room ${phase === "finished" ? "is-finished" : ""}`}>
      <div className="bc-room-head">
        <span className="bc-room-no">{ROMAN[room.no]}</span>
        <div className="bc-room-name">
          <h3>{room.name}</h3>
          <span>{n} 名</span>
        </div>
      </div>
      <BcRankList key={revealKey} ranking={room.ranking} reveal={phase === "result"} finished={phase === "finished"} maxRows={G1_SIDE_BY_SIDE_MAX} />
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
      <p className="bc-verdict">{minority ? `少数派は「${minority === "yes" ? "YES" : "NO"}」` : `${voidReason(result)}のため、このターンは無効`}</p>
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
  if (game.revealed.length === 0) return <BcCenterNotice title={game.nextRank ? `まもなく ${game.nextRank}位を発表` : "まもなく発表します"} />;
  const list = [...game.revealed].sort((a, b) => a.rank - b.rank);
  return (
    <div className="bc-final" key={game.revealed.map((w) => w.id).join(",")}>
      <Lotus className="bc-final-lotus" />
      <p className="bc-final-title">TOP 5</p>
      <ol className={`bc-final-list ${list.length > 3 ? "is-many" : ""}`}>
        {list.map((w, i) => (
          <li key={w.id} style={{ "--i": i } as CSSProperties}>
            <span className="bc-final-name">
              {w.rank}位　{w.name}
            </span>
            <span className="bc-final-medal">
              {game.scoring === "points" ? "得点" : "有効なメダル"} <b>{w.score}</b> {game.scoring === "points" ? "点" : "枚"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
