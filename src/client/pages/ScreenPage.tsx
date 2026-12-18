// 投影用画面（会場の中継）。1920×1080 を基準に、どの解像度でも縦横比を保って拡大・縮小する
// プレイ中の参加者だけでなく、敗退者・観戦者・運営も楽しめるように演出する
// 表示するのはサーバーから届いた「投影用の画面データ」だけ（締切前の投票内容などは届かない）
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { GAME3_END_THRESHOLD } from "../../shared/games/game3";
import { formatYen, setMoneyFormat } from "../../shared/money";
import type { FinalScreenView } from "../../shared/final";
import type { Game1Phase, Game1ScreenRoom, Game1ScreenView } from "../../shared/games/game1";
import type { Game2Phase, Game2ScreenView } from "../../shared/games/game2";
import { voidReason, type Game3Phase, type Game3ScreenView } from "../../shared/games/game3";
import type { NoticeView, ScreenView, TimerView } from "../../shared/views";
import { Game2Board } from "../components/Game2Board";
import { useGameConnection, type ConnectionStatus } from "../lib/connection";
import { formatRemaining, useTimerRemaining } from "../lib/timer";
import { NoiseLayer } from "../player/NoiseLayer";
import { Corners, HgtEmblem, HgtLogo, Lotus } from "../player/Ornament";
import { pad2 } from "../player/components";
import "../player/noir.css";
import "../screen/broadcast.css";

const ROMAN = ["I", "II", "III"] as const;

export function ScreenPage() {
  // 中継画面はキーなしで開ける（会場モニターは /screen を開くだけ。映すのは公開情報だけ）
  const conn = useGameConnection<ScreenView>({ role: "screen" });
  const view = conn.view;
  // 金額の表示形式（管理画面の設定）
  setMoneyFormat(view?.money);
  // 演出用の画像だけを映すモニター（/screen?mode=art。密輸ゲームの 331・332 教室など）
  if (artMode()) return <ArtScreen />;
  return (
    <div className="noir bc">
      <NoiseLayer />
      <div className="bc-stage">
        <Corners />
        {view ? (
          <Broadcast view={view} status={conn.status} clockOffset={conn.clockOffset} />
        ) : (
          <BcFrame head={{ eyebrow: "HGT LIVE", title: "" }} status={conn.status} body={<BcCenterNotice title="接続しています…" />} />
        )}
      </div>
    </div>
  );
}

/** URL に ?mode=art があれば、ゲームの情報を出さず、演出用の画像だけを映す */
function artMode(): boolean {
  return new URLSearchParams(location.search).get("mode") === "art";
}

/**
 * 演出用の画像だけの表示（クリック・スクロール不要）。HGT のマークだけを縦横中央に出し、
 * 金額・対戦結果・投票などの情報は一切表示しない（その部屋で進行中の対戦に影響させないため）
 */
function ArtScreen() {
  return (
    <div className="noir bc bc-art">
      <NoiseLayer />
      <div className="bc-stage">
        <Corners />
        <div className="bc-art-body">
          <HgtEmblem />
        </div>
      </div>
    </div>
  );
}

/**
 * この会場モニターが置かれている部屋（URL の ?room=1〜3。指定がなければ全室）
 * 英雄ゲームでも3部屋すべてを表示し、指定した部屋だけを目立たせる
 */
function monitorRoom(): number | null {
  const n = Number(new URLSearchParams(location.search).get("room"));
  return Number.isInteger(n) && n >= 1 && n <= 3 ? n - 1 : null;
}

function Broadcast({ view, status, clockOffset }: { view: ScreenView; status: ConnectionStatus; clockOffset: number }) {
  const game = view.game;
  const common = { status, timer: view.timer, clockOffset, notice: game.screen === "waiting" ? null : view.notice };
  switch (game.screen) {
    case "waiting":
      // 待機画面ではタイマーを本文に大きく出すので、上部には出さない
      return (
        <BcFrame
          {...common}
          timer={null}
          head={{ eyebrow: "HGT LIVE", title: view.notice ? NOTICE_LABEL[view.notice.kind] : "待機中" }}
          body={<BcWaiting view={view} clockOffset={clockOffset} />}
        />
      );
    case "game1":
      return (
        <BcFrame
          {...common}
          head={{
            eyebrow: "GAME 01",
            title: "英雄ゲーム",
            badge: game.phase === "finished" && !game.announced ? "まもなく発表" : GAME1_LABEL[game.phase],
            live: game.phase === "voting" || (game.phase === "finished" && game.announced),
            turn: game.turn,
            totalTurns: game.totalTurns,
          }}
          body={<BcGame1 game={game} />}
        />
      );
    case "game2":
      return (
        <BcFrame
          {...common}
          head={{
            eyebrow: "GAME 02",
            title: "密輸ゲーム",
            badge: GAME2_LABEL[game.phase],
            live: game.phase === "playing",
            // 表記は「第N回戦 / 全M回戦」（全体で何回目の対戦か）
            turn: game.phase === "setup" ? 0 : game.battles.nextBattle,
            totalTurns: game.battles.totalBattles,
            turnLabel: "回戦",
          }}
          body={<BcGame2 game={game} />}
        />
      );
    case "game3":
      return (
        <BcFrame
          {...common}
          head={{
            eyebrow: "GAME 03",
            title: "少数決",
            badge: (game.revote && (game.phase === "voting" || game.phase === "closed") ? "再投票・" : "") + GAME3_LABEL[game.phase],
            live: game.phase === "voting",
            turn: game.turn,
          }}
          body={<BcGame3 game={game} />}
        />
      );
    case "final":
      return (
        <BcFrame
          {...common}
          head={{ eyebrow: "FINAL", title: "総合ランキング", badge: game.published ? `${game.standings.length}名` : "まもなく発表", live: game.published }}
          body={<BcFinal game={game} />}
        />
      );
  }
}

const NOTICE_LABEL = { waiting: "待機中", break: "休憩中", move: "移動" } as const;
const GAME1_LABEL: Record<Game1Phase, string> = { setup: "準備中", voting: "投票受付中", result: "結果発表", finished: "勝者発表" };
const GAME2_LABEL: Record<Game2Phase, string> = { setup: "準備中", playing: "対戦中", finished: "決着" };
const GAME3_LABEL: Record<Game3Phase, string> = {
  setup: "準備中",
  question: "質問を作成中",
  voting: "投票受付中",
  closed: "投票締切",
  result: "結果発表",
  finished: "ゲーム終了",
};
const STATUS_LABEL: Record<ConnectionStatus, string> = { open: "接続済み", connecting: "接続中", reconnecting: "再接続中" };

interface BcHead {
  /** GAME 01 などの小見出し */
  eyebrow: string;
  title: string;
  badge?: string;
  live?: boolean;
  turn?: number;
  totalTurns?: number;
  /** 番号の見出し（初期値「ターン」。密輸ゲームは「回戦」） */
  turnLabel?: string;
}

/**
 * 共通の枠：上部（ロゴ・GAME番号・ゲーム名・ターン・進行状態・タイマー・接続状況）、本文、下部
 * ゲーム名とターンは会場の後ろからでも読めるよう大きく出し、ページが自動で切り替わっても固定する
 */
function BcFrame(props: {
  head: BcHead;
  status: ConnectionStatus;
  body: ReactNode;
  timer?: TimerView | null;
  clockOffset?: number;
  notice?: NoticeView | null;
}) {
  const h = props.head;
  return (
    <>
      <div className="bc-head">
        <HgtLogo />
        <div className="bc-title-block">
          <span className="bc-eyebrow">{h.eyebrow}</span>
          <h1 className="bc-title">{h.title}</h1>
        </div>
        <div className="bc-head-side">
          {!!h.turn && (
            <span className="bc-turn">
              <span className="bc-turn-label">{h.turnLabel ?? "ターン"}</span>
              <span className="bc-turn-no">{pad2(h.turn)}</span>
              {!!h.totalTurns && <span className="bc-turn-total">/ {pad2(h.totalTurns)}</span>}
            </span>
          )}
          <div className="bc-head-meta">
            {h.badge && (
              <span className={`bc-badge ${h.live ? "is-live" : ""}`}>
                <span className="nr-dot" />
                {h.badge}
              </span>
            )}
            {props.timer && <BcTimer timer={props.timer} clockOffset={props.clockOffset ?? 0} />}
            <span className={`bc-conn is-${props.status}`} title={STATUS_LABEL[props.status]}>
              <span className="nr-dot" />
              {props.status !== "open" && STATUS_LABEL[props.status]}
            </span>
          </div>
        </div>
      </div>
      <div className="bc-body">{props.body}</div>
      <div className="bc-foot">
        <span>HAL GAMING TOMOE</span>
        {props.notice && (
          <span className="bc-foot-notice">
            {NOTICE_LABEL[props.notice.kind]}のご案内：{props.notice.title}
            {props.notice.startAt && `（${props.notice.startAt}）`}
          </span>
        )}
        <span className="bc-foot-live">HGT LIVE</span>
      </div>
    </>
  );
}

/** タイマー（残り時間はこの部品の中だけで更新する） */
function BcTimer({ timer, clockOffset, large }: { timer: TimerView; clockOffset: number; large?: boolean }) {
  const remaining = useTimerRemaining(timer, clockOffset) ?? 0;
  return (
    <span className={`bc-timer ${large ? "is-large" : ""} ${timer.endsAt === null ? "is-paused" : remaining === 0 ? "is-over" : remaining < 60_000 ? "is-low" : ""}`}>
      <span className="bc-timer-label">{timer.label}</span>
      <span className="bc-timer-value">{formatRemaining(remaining)}</span>
      {timer.endsAt === null && <span className="bc-timer-label">一時停止中</span>}
      {timer.endsAt !== null && remaining === 0 && <span className="bc-timer-label">時間です</span>}
    </span>
  );
}

/**
 * 一覧の自動ページ送り。total 件を per 件ずつに分け、ms ごとに次のページへ（クリックやキー操作は不要）
 * 各ページの件数はなるべくそろえる（25人・最大13件なら 13・12）
 */
function usePager(total: number, max: number, ms: number, resetKey: string): { page: number; pages: number; per: number } {
  const pages = Math.max(1, Math.ceil(total / max));
  const per = Math.max(1, Math.ceil(total / pages));
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey, pages]);
  useEffect(() => {
    if (pages <= 1) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages), ms);
    return () => clearInterval(t);
  }, [pages, ms, resetKey]);
  return { page: Math.min(page, pages - 1), pages, per };
}

/** ページの位置（●○○） */
function PageDots({ page, pages }: { page: number; pages: number }) {
  if (pages <= 1) return null;
  return (
    <span className="bc-dots" aria-hidden="true">
      {Array.from({ length: pages }, (_, i) => (
        <span key={i} className={i === page ? "is-on" : ""} />
      ))}
    </span>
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

// ---------- 待機・休憩・移動 ----------

/** 待機画面で順番に見せる情報（運営の案内は常に左に大きく出し、右側だけを自動で切り替える） */
type WaitingPanel = "ranking" | "recap";
const WAITING_ROTATE_MS = 15000;
const RANK_ROWS = 10;

function BcWaiting({ view, clockOffset }: { view: ScreenView; clockOffset: number }) {
  const game = view.game;
  const recap = game.screen === "waiting" ? game.recap : undefined;
  const hasRecap = !!recap && !!(recap.game1 || recap.game2 || recap.game3);
  const ranking = view.medalRanking?.entries ?? [];
  const panels: WaitingPanel[] = [...(ranking.length > 0 ? (["ranking"] as const) : []), ...(hasRecap ? (["recap"] as const) : [])];
  const rankPager = usePager(ranking.length, RANK_ROWS, WAITING_ROTATE_MS, String(view.medalRanking?.at ?? 0));
  // ランキングのページを一巡したら、直近の結果へ切り替える
  const [panelIndex, setPanelIndex] = useState(0);
  useEffect(() => {
    if (panels.length <= 1) return;
    const t = setInterval(() => setPanelIndex((i) => (i + 1) % panels.length), WAITING_ROTATE_MS * Math.max(1, rankPager.pages));
    return () => clearInterval(t);
  }, [panels.length, rankPager.pages]);
  const panel = panels[Math.min(panelIndex, panels.length - 1)];
  const room = monitorRoom();
  const notice = view.notice;
  return (
    // 右側に出すもの（ランキング・直近の結果）がないときは、HGT のマークと案内を画面の中央に出す
    <div className={`bc-waiting ${panels.length === 0 ? "is-single" : ""}`}>
      <div className="bc-waiting-main">
        {room !== null && <p className="bc-waiting-room">{ROOM_LABELS[room]}</p>}
        {notice ? (
          <div className="bc-notice">
            <span className="bc-notice-kind">{NOTICE_LABEL[notice.kind]}のご案内</span>
            <p className="bc-notice-title">{notice.title}</p>
            {notice.body && <p className="bc-notice-body">{notice.body}</p>}
            {(notice.next || notice.startAt) && (
              <p className="bc-notice-next">
                {notice.next && (
                  <>
                    次のゲーム <b>{notice.next}</b>
                  </>
                )}
                {notice.startAt && (
                  <>
                    開始予定 <b>{notice.startAt}</b>
                  </>
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="bc-waiting-emblem">
            <HgtEmblem />
            <p className="bc-waiting-msg">次のゲームまでお待ちください</p>
          </div>
        )}
        {view.timer && <BcTimer timer={view.timer} clockOffset={clockOffset} large />}
      </div>
      {panel === "ranking" && (
        <div className="bc-panel bc-medal-rank" key={`rank-${rankPager.page}`}>
          <h2 className="bc-panel-title">
            メダルランキング
            <small>{new Date(view.medalRanking!.at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })} 時点</small>
            <PageDots page={rankPager.page} pages={rankPager.pages} />
          </h2>
          <ol className="bc-rank-list">
            {ranking.slice(rankPager.page * rankPager.per, (rankPager.page + 1) * rankPager.per).map((r, i) => (
              <li key={r.userId} className={`bc-rank-row ${r.rank === 1 ? "is-top" : ""}`} style={{ "--i": i } as CSSProperties}>
                <span className="bc-rank-no">{pad2(r.rank)}</span>
                <span className="bc-rank-name">{r.name}</span>
                <span className="bc-leader" />
                <span className="bc-rank-val">
                  {r.score.toLocaleString("ja-JP")}
                  <small>{r.score === r.validCount ? "枚" : "pt"}</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {panel === "recap" && recap && <BcRecap recap={recap} />}
      {!panel && <div />}
    </div>
  );
}

/** 直近のゲーム結果（発表済みのものだけ） */
function BcRecap({ recap }: { recap: NonNullable<Extract<ScreenView["game"], { screen: "waiting" }>["recap"]> }) {
  return (
    <div className="bc-panel bc-recap">
      <h2 className="bc-panel-title">これまでの結果</h2>
      {recap.game3 && (
        <div className="bc-recap-item">
          <span className="bc-eyebrow">GAME 03 少数決</span>
          <p>勝ち残り {recap.game3.survivors.length > 0 ? recap.game3.survivors.join("・") : "なし"}</p>
        </div>
      )}
      {recap.game2 && (
        <div className="bc-recap-item">
          <span className="bc-eyebrow">GAME 02 密輸ゲーム</span>
          <p>
            <b>{recap.game2.winnerName}</b> の勝利　
            {[...recap.game2.groups].reverse().map((g) => `${g.name} ${formatYen(g.total)}`).join("／")}
          </p>
        </div>
      )}
      {recap.game1 && (
        <div className="bc-recap-item">
          <span className="bc-eyebrow">GAME 01 英雄ゲーム</span>
          <p>
            勝ち残り <b>{recap.game1.total}</b> 名（{recap.game1.rooms.map((r) => `${r.name} ${r.winners}名`).join("・")}）
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- 英雄ゲーム ----------

const ROOM_LABELS = ["部屋1", "部屋2", "部屋3"] as const;
/** 1ページに出す最大の人数（25人なら 13・12 の2ページ） */
const G1_ROWS = 13;
/** 投票の進み具合を一緒に出すときの最大の人数（25人なら 9・8・8 の3ページ） */
const G1_ROWS_WITH_PROGRESS = 9;
/** 一覧のページを切り替える間隔 */
const G1_PAGE_MS = 14000;

/**
 * 英雄ゲーム：3部屋を常に横に並べる（特定の部屋だけを表示することはしない）
 * 各部屋の枠の中に、上から「部屋名」「投票の進み具合」「得票ランキング（自動でページ送り）」を出す
 */
function BcGame1({ game }: { game: Game1ScreenView }) {
  if (game.phase === "setup" && game.turn === 0) return <BcCenterNotice title="まもなく投票が始まります" />;
  const rooms = game.rooms.filter((r) => r.ranking.length > 0);
  if (rooms.length === 0) return <BcCenterNotice title="チームの割り当てを待っています" />;
  const highlight = monitorRoom();
  const voting = game.phase === "voting" || game.phase === "setup";
  // 投票中は「前のターンまでの累計」。1ターン目は前の結果がないので、進み具合を大きく出す
  const showRanking = !voting || game.turn >= 2;
  // 投票の進み具合を上に出すときは、一覧の行を減らして文字の大きさを保つ
  const rankingLabel = voting ? `ターン${game.turn - 1}までの累計` : game.phase === "result" ? `ターン${game.turn} 結果・累計得票` : game.announced ? "勝ち残り確定" : "まもなく勝者を発表";
  return (
    <div className="bc-g1">
      <div className="bc-subhead">
        <h2>{voting ? (game.phase === "voting" ? "投票受付中" : "次のターンの準備中") : rankingLabel}</h2>
        <span>{[game.winnersPerRoom > 0 ? `勝ち残り 各チーム ${game.winnersPerRoom} 名` : "", "累計得票の多い順"].filter(Boolean).join("・")}</span>
      </div>
      <div className="bc-rooms">
        {rooms.map((room) => (
          <BcRoomCard
            key={room.no}
            room={room}
            phase={game.phase}
            turn={game.turn}
            showRanking={showRanking}
            rankingLabel={rankingLabel}
            highlight={highlight === room.no}
            announced={game.announced}
          />
        ))}
      </div>
    </div>
  );
}

function BcRoomCard(props: {
  room: Game1ScreenRoom;
  phase: Game1Phase;
  turn: number;
  showRanking: boolean;
  rankingLabel: string;
  highlight: boolean;
  announced: boolean;
}) {
  const { room, phase } = props;
  const p = room.progress;
  const total = p?.total ?? room.ranking.length;
  const done = p?.voted ?? 0;
  const ratio = total > 0 ? done / total : 0;
  const resetKey = `${room.no}-${props.turn}-${phase}-${props.announced}`;
  // 進み具合の欄を出すときは、一覧の行を減らして文字の大きさを保つ（詰め込まない）
  const maxRows = Math.max(5, G1_ROWS - (p ? G1_ROWS - G1_ROWS_WITH_PROGRESS : 0));
  const pager = usePager(room.ranking.length, maxRows, G1_PAGE_MS, resetKey);
  const rows = room.ranking.slice(pager.page * pager.per, (pager.page + 1) * pager.per);
  const reveal = phase === "result";
  const finished = phase === "finished" && props.announced;
  return (
    <div className={`bc-panel bc-room ${props.highlight ? "is-here" : ""} ${finished ? "is-finished" : ""}`}>
      <div className="bc-room-head">
        <span className="bc-room-no">{ROMAN[room.no]}</span>
        <div className="bc-room-name">
          <h3>{room.name}</h3>
          <span>
            {room.ranking.length} 名{props.highlight && <b className="bc-here">このチーム</b>}
          </span>
        </div>
        {p && (
          <span className={`bc-room-state ${done === total && total > 0 ? "is-done" : ""}`}>{done === total && total > 0 ? "投票完了" : "受付中"}</span>
        )}
      </div>
      {p && (
        <div className="bc-room-progress">
          <span className="bc-room-progress-count">
            <b>{done}</b> / {total} 名 投票済み
          </span>
          <span className="bc-room-progress-pct">{Math.round(ratio * 100)}%</span>
          <div className="bc-progress-bar" aria-hidden="true">
            <span style={{ width: `${ratio * 100}%` }} />
          </div>
        </div>
      )}
      {props.showRanking ? (
        <div className="bc-room-ranking">
          <div className="bc-room-ranking-head">
            <span>{props.rankingLabel}</span>
            <PageDots page={pager.page} pages={pager.pages} />
          </div>
          <ol className={`bc-room-rank ${reveal ? "is-reveal" : ""} ${finished ? "is-finished" : ""}`} key={`${resetKey}-${pager.page}`} style={{ "--rows": pager.per } as CSSProperties}>
            {rows.map((r, i) => (
              <li key={r.id} className={`bc-big-row ${r.winner ? "is-winner" : ""}`} style={{ "--d": reveal ? rows.length - 1 - i : i } as CSSProperties}>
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
        </div>
      ) : (
        p && (
          <div className="bc-room-ring">
            <ProgressRing ratio={ratio} />
          </div>
        )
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

/** 過去の対戦の一覧の1ページの件数 */
const G2_BATTLE_ROWS = 6;

/** 密輸ゲーム：北の国（左）・南の国（右）を並べる。下に対戦の状況と、これまでの対戦（自動でページ送り） */
function BcGame2({ game }: { game: Game2ScreenView }) {
  const b = game.battles;
  const pager = usePager(b.recent.length, G2_BATTLE_ROWS, 12000, String(b.total));
  const rows = b.recent.slice(pager.page * pager.per, (pager.page + 1) * pager.per);
  const name = (no: number) => game.groups[no]?.name ?? "";
  return (
    <div className="bc-g2">
      <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} />
      <div className="bc-g2-battles">
        <div className="bc-g2-status">
          <span className="bc-eyebrow">回戦</span>
          <p>
            第 <b>{b.nextBattle}</b> 回戦 / 全 {b.totalBattles} 回戦
          </p>
          <p className="bc-g2-counts">
            密輸した回数 北 <b>{b.counts[1]}</b> ・ 南 <b>{b.counts[0]}</b>
          </p>
        </div>
        <div className="bc-g2-log">
          <div className="bc-room-ranking-head">
            <span>これまでの対戦</span>
            <PageDots page={pager.page} pages={pager.pages} />
          </div>
          {rows.length === 0 ? (
            <p className="bc-empty">まだ対戦はありません</p>
          ) : (
            <ol key={pager.page}>
              {rows.map((r, i) => (
                <li key={r.no} className={r.result === "smuggled" ? "is-smuggled" : "is-caught"} style={{ "--i": i } as CSSProperties}>
                  <span className="bc-g2-no">第{r.no}回戦</span>
                  <span className="bc-g2-who">
                    {name(r.attacker)}
                    {r.smugglerName && `（${r.smugglerName}）`}
                  </span>
                  <span className="bc-g2-result">
                    {r.result === "smuggled"
                      ? `密輸成功 ${formatYen(r.amount)}${r.penalty > 0 ? `＋${formatYen(r.penalty)}` : ""}`
                      : r.result === "caught"
                        ? `${r.inspectorName ?? name(1 - r.attacker)}が検査成功 ${formatYen(r.amount)}`
                        : r.result === "falseDoubt"
                          ? `ダウト失敗 ${formatYen(r.penalty)}`
                          : "空でパス"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- 少数決 ----------

function BcGame3({ game }: { game: Game3ScreenView }) {
  const r = game.result;
  const showResult = r && (game.phase === "result" || game.phase === "finished");
  // 前のターンの結果（今のターンの結果を出していないとき）
  const previous = !showResult ? (game.history.at(-1) ?? null) : null;
  return (
    <div className="bc-g3">
      <p className="bc-g3-owner">
        <span>質問者</span>
        {game.ownerName ?? "未定"}
        <span className="bc-g3-active">
          勝ち残り <b>{game.activeCount}</b> 名
        </span>
      </p>
      {game.question ? (
        <div className="bc-question">
          <span className="bc-question-label">
            {game.revote ? "再投票" : "質問"}
            <b>{pad2(game.turn)}</b>
          </span>
          <p>{game.question}</p>
        </div>
      ) : (
        game.phase !== "finished" && <BcCenterNotice title={game.phase === "setup" ? "まもなく始まります" : "質問者が質問を考えています…"} />
      )}

      {(game.phase === "voting" || game.phase === "closed") && game.progress && (
        <div className="bc-g3-progress">
          <p className="bc-g3-progress-label">{game.phase === "closed" ? "投票締切 ― まもなく結果発表" : "投票受付中 ― 勝ち残りは投票必須（投票しないと敗退）・敗退した人も任意で投票できます"}</p>
          <p className="bc-g3-progress-no">
            <b>{game.progress.answered}</b>
            <span>
              / {game.progress.total} 名 投票済み（勝ち残り）{game.progress.optional > 0 && `・敗退者 ${game.progress.optional} 名も投票`}
            </span>
          </p>
          <div className="bc-g3-bar">
            <div style={{ width: `${game.progress.total > 0 ? (game.progress.answered / game.progress.total) * 100 : 0}%` }} />
          </div>
        </div>
      )}

      {showResult && r && !game.survivorNames && <BcGame3Result key={`${r.turn}-${r.revote}`} result={r} activeCount={game.activeCount} />}

      {game.survivorNames && (
        <div className="bc-survivors">
          <p className="bc-survivors-title">勝ち残り</p>
          {game.survivorNames.length === 0 ? (
            <p className="bc-center-sub">勝ち残りはいません</p>
          ) : (
            <ul>
              {game.survivorNames.map((name, i) => (
                <li key={name} style={{ "--i": i } as CSSProperties}>
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {previous && game.phase !== "finished" && (
        <p className="bc-g3-previous">
          <span>
            前回（ターン{previous.turn}
            {previous.revote && "・再投票"}）
          </span>
          「{previous.question}」 YES {previous.yes} ／ NO {previous.no} →{" "}
          {previous.majority === null
            ? `${voidReason(previous)}のため無効`
            : `少数派 ${previous.majority === "yes" ? "NO" : "YES"}・敗退 ${previous.eliminatedNames.length} 名`}
        </p>
      )}
    </div>
  );
}

function BcGame3Result({ result, activeCount }: { result: NonNullable<Game3ScreenView["result"]>; activeCount: number }) {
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
      {result.eliminatedNames.length > 0 && <BcEliminatedNames names={result.eliminatedNames} />}
      {result.noAnswerNames.length > 0 && <p className="bc-eliminated">うち投票しなかったため敗退：{result.noAnswerNames.length} 名</p>}
      {activeCount <= GAME3_END_THRESHOLD && <p className="bc-eliminated">勝ち残りが {activeCount} 名になりました。少数決はまもなく終了します</p>}
    </div>
  );
}

/** 敗退した人の名前。多いときは省略せず、自動でページを送って全員を出す */
const ELIMINATED_PER_PAGE = 16;
function BcEliminatedNames({ names }: { names: string[] }) {
  const pager = usePager(names.length, ELIMINATED_PER_PAGE, 7000, names.join(","));
  return (
    <p className="bc-eliminated" key={pager.page}>
      <span>
        このターンの敗退 {names.length} 名{pager.pages > 1 && `（${pager.page + 1}/${pager.pages}）`}
      </span>
      {names.slice(pager.page * pager.per, (pager.page + 1) * pager.per).join("・")}
    </p>
  );
}

// ---------- 最終結果 ----------

/** 1ページに出す人数（2列×6行）。収まらないときは自動でページを送る */
const FINAL_PAGE_SIZE = 12;
const FINAL_PAGE_MS = 8000;

/**
 * 総合ランキング：総合1位を CHAMPION として大きく出し、有効メダルを持つ全員の順位を下に並べる。
 * 1画面に収まらないときは自動でページを送る（クリック・スクロールは不要）
 */
function BcFinal({ game }: { game: FinalScreenView }) {
  const unit = game.scoring === "points" ? "点" : "pt";
  const pages = Math.max(1, Math.ceil(game.standings.length / FINAL_PAGE_SIZE));
  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
    if (pages <= 1) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages), FINAL_PAGE_MS);
    return () => clearInterval(t);
  }, [pages, game.standings.length]);
  if (!game.published) {
    return (
      <BcCenterNotice
        title="まもなく総合ランキングを発表します"
        sub={game.lastSurvivors.length > 0 ? `少数決の最終勝者：${game.lastSurvivors.join("、")}` : "有効メダルのポイントで順位を決めます"}
      />
    );
  }
  const champions = game.champions;
  const rows = game.standings.slice(page * FINAL_PAGE_SIZE, (page + 1) * FINAL_PAGE_SIZE);
  return (
    <div className="bc-final has-champion">
      <Lotus className="bc-final-lotus" />
      <div className={`bc-champion is-n${Math.min(champions.length, 4)}`} key={champions.map((c) => c.id).join(",")}>
        <span className="bc-champion-label">CHAMPION{champions.length > 1 ? `（同率1位 ${champions.length}名）` : ""}</span>
        <div className="bc-champion-names">
          {champions.map((c) => (
            <p key={c.id} className="bc-champion-name">
              {c.name}
            </p>
          ))}
        </div>
        <p className="bc-final-medal">
          有効メダル <b>{champions[0]!.validCount}</b> 枚 ・ <b>{champions[0]!.score.toLocaleString("ja-JP")}</b> {unit}
        </p>
      </div>
      <ol className="bc-rank-table" key={page}>
        {rows.map((r) => (
          <li key={r.id} className={r.rank === 1 ? "is-champion" : ""}>
            <span className="bc-rank-no">{r.rank}位</span>
            <span className="bc-rank-name">{r.name}</span>
            <span className="bc-rank-medal">{r.validCount}枚</span>
            <span className="bc-rank-pt">
              {r.score.toLocaleString("ja-JP")}
              <small>{unit}</small>
            </span>
          </li>
        ))}
      </ol>
      {pages > 1 && (
        <p className="bc-final-next">
          {page + 1} / {pages} ページ（自動で切り替わります）
        </p>
      )}
    </div>
  );
}
