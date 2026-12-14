// 投影用画面（会場の中継）。1920×1080 を基準に、どの解像度でも縦横比を保って拡大・縮小する
// プレイ中の参加者だけでなく、敗退者・観戦者・運営も楽しめるように演出する
// 表示するのはサーバーから届いた「投影用の画面データ」だけ（締切前の投票内容などは届かない）
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { GAME3_END_THRESHOLD } from "../../shared/games/game3";
import { formatYen } from "../../shared/money";
import type { FinalScreenView } from "../../shared/final";
import type { Game1Phase, Game1ScreenRoom, Game1ScreenView } from "../../shared/games/game1";
import type { Game2Phase, Game2ScreenView } from "../../shared/games/game2";
import { voidReason, type Game3Phase, type Game3ScreenView } from "../../shared/games/game3";
import type { PublishedMission } from "../../shared/missions";
import type { NoticeView, ScreenView, TimerView } from "../../shared/views";
import { Game2Board } from "../components/Game2Board";
import { useGameConnection, type ConnectionStatus } from "../lib/connection";
import { formatRemaining, useTimerRemaining } from "../lib/timer";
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
        {view ? (
          <Broadcast view={view} status={conn.status} clockOffset={conn.clockOffset} />
        ) : (
          <BcFrame head={{ eyebrow: "HGT LIVE", title: "" }} status={conn.status} body={<BcCenterNotice title="接続しています…" />} />
        )}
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
          body={<BcGame1 game={game} missions={view.missions} />}
        />
      );
    case "game2":
      return (
        <BcFrame
          {...common}
          head={{
            eyebrow: "GAME 02",
            title: "密輸ゲーム",
            badge: game.battles.extra && game.phase === "playing" ? "延長戦" : GAME2_LABEL[game.phase],
            live: game.phase === "playing",
            battle: game.battles.total > 0 || game.phase === "playing" ? { no: game.battles.total, total: game.battles.regularBattles } : undefined,
          }}
          body={<BcGame2 game={game} missions={view.missions} />}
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
            totalTurns: game.totalTurns,
          }}
          body={<BcGame3 game={game} missions={view.missions} />}
        />
      );
    case "final":
      return (
        <BcFrame
          {...common}
          head={{ eyebrow: "FINAL", title: "最終結果", badge: game.done ? "発表完了" : game.revealed.length > 0 ? "発表中" : "まもなく発表", live: game.revealed.length > 0 && !game.done }}
          body={<BcFinal game={game} missions={view.missions} />}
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
  /** 密輸ゲームの対戦数（ターンの代わりに出す） */
  battle?: { no: number; total: number };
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
              <span className="bc-turn-label">ターン</span>
              <span className="bc-turn-no">{pad2(h.turn)}</span>
              {!!h.totalTurns && <span className="bc-turn-total">/ {pad2(h.totalTurns)}</span>}
            </span>
          )}
          {h.battle && (
            <span className="bc-turn">
              <span className="bc-turn-label">対戦</span>
              <span className="bc-turn-no">{pad2(h.battle.no)}</span>
              {h.battle.no <= h.battle.total && <span className="bc-turn-total">/ {pad2(h.battle.total)}</span>}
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
  const hasRecap = !!recap && !!(recap.game1 || recap.game2 || recap.game3 || view.missions.length > 0);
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
    <div className="bc-waiting">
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
                  {r.score}
                  <small>{r.score === r.validCount ? "枚" : "点"}</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {panel === "recap" && recap && <BcRecap recap={recap} missions={view.missions} />}
      {!panel && <div />}
    </div>
  );
}

/** 直近のゲーム結果（発表済みのものだけ） */
function BcRecap({ recap, missions }: { recap: NonNullable<Extract<ScreenView["game"], { screen: "waiting" }>["recap"]>; missions: PublishedMission[] }) {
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
            {recap.game2.groups.map((g) => `${g.name} ${formatYen(g.total)}`).join("／")}
          </p>
        </div>
      )}
      {missions.length > 0 && (
        <div className="bc-recap-item">
          <span className="bc-eyebrow">SECRET MISSION</span>
          <p>
            達成 <b>{missions.length}</b> 名（{missions.slice(0, 6).map((m) => m.name).join("・")}
            {missions.length > 6 && ` ほか ${missions.length - 6} 名`}）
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
/** ミッションの欄（2行）を出すときに減らす行数 */
const G1_ROWS_FOR_MISSIONS = 4;
/** 一覧のページを切り替える間隔 */
const G1_PAGE_MS = 14000;

/**
 * 英雄ゲーム：3部屋を常に横に並べる（特定の部屋だけを表示することはしない）
 * 各部屋の枠の中に、上から「部屋名」「投票の進み具合」「得票ランキング（自動でページ送り）」を出す
 */
function BcGame1({ game, missions }: { game: Game1ScreenView; missions: PublishedMission[] }) {
  if (game.phase === "setup" && game.turn === 0) return <BcCenterNotice title="まもなく投票が始まります" />;
  const rooms = game.rooms.filter((r) => r.ranking.length > 0);
  if (rooms.length === 0) return <BcCenterNotice title="部屋の割り当てを待っています" />;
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
        <span>{[game.winnersPerRoom > 0 ? `勝ち残り 各部屋 ${game.winnersPerRoom} 名` : "", "累計得票の多い順"].filter(Boolean).join("・")}</span>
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
            missions={missions.filter((m) => m.game === "game1" && m.room === room.no)}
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
  /** この部屋の人の、公開済みのミッション達成（英雄ゲーム中に公開したもの） */
  missions: PublishedMission[];
}) {
  const { room, phase } = props;
  const p = room.progress;
  const total = p?.total ?? room.ranking.length;
  const done = p?.voted ?? 0;
  const ratio = total > 0 ? done / total : 0;
  const resetKey = `${room.no}-${props.turn}-${phase}-${props.announced}`;
  // 進み具合・ミッションの欄を出すときは、一覧の行を減らして文字の大きさを保つ（詰め込まない）
  const maxRows = Math.max(5, G1_ROWS - (p ? G1_ROWS - G1_ROWS_WITH_PROGRESS : 0) - (props.missions.length > 0 ? G1_ROWS_FOR_MISSIONS : 0));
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
            {room.ranking.length} 名{props.highlight && <b className="bc-here">この部屋</b>}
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
      {/* ミッションの達成者はランキングの直下に。いなければ枠ごと出さない */}
      {props.missions.length > 0 && <BcMissionStrip missions={props.missions} rows={2} />}
    </div>
  );
}

/** 公開済みのミッション達成（多いときは自動でページ送り。省略しない） */
function BcMissionStrip({ missions, rows }: { missions: PublishedMission[]; rows: number }) {
  const pager = usePager(missions.length, rows, 8000, missions.map((m) => m.name).join(","));
  const shown = missions.slice(pager.page * pager.per, (pager.page + 1) * pager.per);
  return (
    <div className="bc-missions">
      <div className="bc-missions-head">
        <span>ミッション達成 {missions.length} 名</span>
        <PageDots page={pager.page} pages={pager.pages} />
      </div>
      <ul key={pager.page}>
        {shown.map((m) => (
          <li key={`${m.name}-${m.at}`}>
            <b>{m.name}</b>
            <span>{m.title}</span>
            {m.turn > 0 && m.game !== "game2" && <small>ターン{m.turn}</small>}
          </li>
        ))}
      </ul>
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

/** 密輸ゲーム：A・Bグループを左右に。下に対戦の状況と、これまでの対戦（自動でページ送り） */
function BcGame2({ game, missions }: { game: Game2ScreenView; missions: PublishedMission[] }) {
  const g2Missions = missions.filter((m) => m.game === "game2");
  const b = game.battles;
  const pager = usePager(b.recent.length, G2_BATTLE_ROWS, 12000, String(b.total));
  const rows = b.recent.slice(pager.page * pager.per, (pager.page + 1) * pager.per);
  const name = (no: number) => game.groups[no]?.name ?? "";
  return (
    <div className="bc-g2">
      <Game2Board groups={game.groups} winner={game.winner} lastSmuggle={game.lastSmuggle} />
      <div className="bc-g2-battles">
        <div className="bc-g2-status">
          <span className="bc-eyebrow">{b.extra ? "延長戦" : "通常戦"}</span>
          <p>
            第 <b>{b.total}</b> 戦{b.total < b.regularBattles && <> / {b.regularBattles} 戦</>}
          </p>
          <p className="bc-g2-counts">
            密輸した回数 A <b>{b.counts[0]}</b> ・ B <b>{b.counts[1]}</b>
          </p>
          {g2Missions.length > 0 && (
            <BcMissionStrip
              missions={[...g2Missions].sort((x, y) => (x.group ?? 9) - (y.group ?? 9)).map((m) => ({ ...m, title: `${m.group === null ? "" : `${name(m.group)}・`}${m.title}` }))}
              rows={3}
            />
          )}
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
                  <span className="bc-g2-no">{r.extra ? "延長" : ""}第{r.no}戦</span>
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

function BcGame3({ game, missions }: { game: Game3ScreenView; missions: PublishedMission[] }) {
  const g3Missions = missions.filter((m) => m.game === "game3");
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
          <p className="bc-g3-progress-label">{game.phase === "closed" ? "投票締切 ― まもなく結果発表" : "投票受付中 ― 敗退した人も投票できます"}</p>
          <p className="bc-g3-progress-no">
            <b>{game.progress.answered}</b>
            <span>/ {game.progress.total} 名 投票済み</span>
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

      {g3Missions.length > 0 && (showResult || game.phase === "finished") && <BcMissionStrip missions={g3Missions} rows={1} />}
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

/** 最終結果：5位から1位へ。1位が発表されたら、特別な演出で大きく出す */
function BcFinal({ game, missions }: { game: FinalScreenView; missions: PublishedMission[] }) {
  const unit = game.scoring === "points" ? "点" : "枚";
  const label = game.scoring === "points" ? "得点" : "有効なメダル";
  if (!game.frozen) return <BcCenterNotice title="まもなく最終結果を発表します" />;
  if (game.revealed.length === 0) return <BcCenterNotice title={game.nextRank ? `まもなく ${game.nextRank}位を発表` : "まもなく発表します"} sub="上位5名を、5位から順に発表します" />;
  const champions = game.revealed.filter((w) => w.rank === 1);
  const others = game.revealed.filter((w) => w.rank !== 1).sort((a, b) => a.rank - b.rank);
  const latestRank = game.revealed.at(-1)!.rank;
  return (
    <div className={`bc-final ${champions.length > 0 ? "has-champion" : ""} ${game.done && missions.length > 0 ? "has-recap" : ""}`}>
      <Lotus className="bc-final-lotus" />
      {champions.length > 0 && (
        // 1位が同点で複数いるときは、人数に合わせて文字を小さくし、2位以下・ミッションの振り返りが画面に収まるようにする
        <div className={`bc-champion is-n${Math.min(champions.length, 4)}`} key={champions.map((c) => c.id).join(",")}>
          <span className="bc-champion-label">CHAMPION</span>
          <div className="bc-champion-names">
            {champions.map((c) => (
              <p key={c.id} className="bc-champion-name">
                {c.name}
              </p>
            ))}
          </div>
          <p className="bc-final-medal">
            {label} <b>{champions[0]!.score}</b> {unit}
          </p>
        </div>
      )}
      {champions.length === 0 && <p className="bc-final-title">TOP 5</p>}
      <ol className={`bc-final-list ${champions.length > 0 ? "is-small" : ""}`}>
        {others.map((w, i) => (
          <li key={w.id} className={w.rank === latestRank ? "is-latest" : ""} style={{ "--i": i } as CSSProperties}>
            <span className="bc-final-rank">{w.rank}位</span>
            <span className="bc-final-name">{w.name}</span>
            <span className="bc-final-medal">
              {label} <b>{w.score}</b> {unit}
            </span>
          </li>
        ))}
      </ol>
      {!game.done && game.nextRank && <p className="bc-final-next">次は {game.nextRank}位の発表です</p>}
      {/* すべて発表した後に、公開済みのミッションを振り返る */}
      {game.done && missions.length > 0 && (
        <div className="bc-final-missions">
          <BcMissionStrip missions={missions} rows={1} />
        </div>
      )}
    </div>
  );
}
