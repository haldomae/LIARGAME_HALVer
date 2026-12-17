// 管理画面（ノートPCでの長時間操作を前提にした業務画面）
// ・左：管理画面内のページ移動（参加者・中継画面は変わらない）
// ・上：どのページからでも、配信中の画面・ゲームの進行状態・タイマー・接続状況を確認でき、取り消しができる
// ・参加者・中継画面の切り替えは上の「配信中の画面」だけで行う（ページ移動とは別）
import { useEffect, useRef, useState } from "react";
import type { Command } from "../../shared/commands";
import { setMoneyFormat } from "../../shared/money";
import type { ScreenId } from "../../shared/types";
import type { AdminView } from "../../shared/views";
import { SingleInputLogin } from "../components/Common";
import { DuplicateGuard } from "../lib/adminGuard";
import { useGameConnection, type ConnectionStatus } from "../lib/connection";
import { load, save } from "../lib/storage";
import { formatRemaining, useTimerRemaining } from "../lib/timer";
import { BackupPage } from "./BackupPage";
import { FinalPage } from "./FinalPage";
import { Game1Page } from "./Game1Page";
import { Game2Page } from "./Game2Page";
import { Game3Page } from "./Game3Page";
import { HistoryPage } from "./HistoryPage";
import { PeoplePage } from "./PeoplePage";
import { SettingsPage } from "./SettingsPage";
import { TradePage } from "./TradePage";
import { ActionButton, AdminProvider, ArmButton, phaseLabel, useAdmin, type PageId, type Send } from "./ui";
import "./admin.css";

const KEY_KEY = "liargame.adminKey";
/** 操作者の名前（操作ログに残す。権限には使わない） */
const OPERATOR_KEY = "liargame.adminOperator";
const PAGE_KEY = "liargame.adminPage";

export const SCREEN_LABELS: Record<ScreenId, string> = { waiting: "待機画面", game1: "英雄ゲーム", game2: "密輸ゲーム", game3: "少数決", final: "最終結果" };

const PAGES: { id: PageId; label: string; icon: string; group: string }[] = [
  { id: "game1", label: "英雄ゲーム", icon: "Ⅰ", group: "ゲーム" },
  { id: "game2", label: "密輸ゲーム", icon: "Ⅱ", group: "ゲーム" },
  { id: "game3", label: "少数決", icon: "Ⅲ", group: "ゲーム" },
  { id: "final", label: "最終結果", icon: "★", group: "ゲーム" },
  { id: "trade", label: "メダル取引", icon: "◎", group: "受付" },
  { id: "people", label: "参加者管理", icon: "●", group: "受付" },
  { id: "settings", label: "イベント設定", icon: "⚙", group: "管理" },
  { id: "history", label: "操作履歴", icon: "≡", group: "管理" },
  { id: "backup", label: "バックアップ・復元", icon: "⇅", group: "管理" },
];
const GROUPS = ["ゲーム", "受付", "管理"];

export function AdminApp() {
  const [key, setKey] = useState<string | null>(() => load(KEY_KEY));
  const [operator, setOperator] = useState<string | null>(() => load(OPERATOR_KEY));
  const conn = useGameConnection<AdminView>(key && operator ? { role: "admin", key, operator } : null);

  if (!key || conn.rejected) {
    return (
      <SingleInputLogin
        title="管理画面"
        label="管理キー"
        error={conn.rejected ? "管理キーが違います" : null}
        onSubmit={(k) => {
          save(KEY_KEY, k);
          setKey(k);
        }}
      />
    );
  }
  // 誰が操作したかを操作ログに残すため、最初に名前を入れてもらう（全員同じ権限）
  if (!operator) {
    return (
      <SingleInputLogin
        title="操作者の名前"
        label="名前（操作ログに残ります。例：しん）"
        onSubmit={(name) => {
          save(OPERATOR_KEY, name);
          setOperator(name);
        }}
      />
    );
  }
  if (!conn.view) {
    return (
      <div className="adm adm-loading">
        <ConnDot status={conn.status} /> 読み込み中…
      </div>
    );
  }
  return (
    <Shell
      view={conn.view}
      rawSend={conn.send}
      status={conn.status}
      error={conn.error}
      adminKey={key}
      operator={operator}
      clockOffset={conn.clockOffset}
      onChangeOperator={() => {
        save(OPERATOR_KEY, null);
        setOperator(null);
      }}
    />
  );
}

function Shell(props: {
  view: AdminView;
  rawSend: Send;
  status: ConnectionStatus;
  error: string | null;
  adminKey: string;
  operator: string;
  clockOffset: number;
  onChangeOperator: () => void;
}) {
  const { view } = props;
  // 金額の表示形式（設定を管理画面の表示にも反映する）
  setMoneyFormat(view.display.money);
  const guard = useRef(new DuplicateGuard());
  // 同じ操作が短い間に2回送られたら、2回目を止める（ボタンの連打・2人の同時操作）
  const send: Send = (c: Command, options) => {
    if (!guard.current.allow(c)) return Promise.resolve("同じ操作が続けて送られたため、2回目を止めました（二重処理の防止）");
    return props.rawSend(c, options);
  };
  const [page, setPage] = useState<PageId>(() => {
    const saved = load(PAGE_KEY);
    return PAGES.some((p) => p.id === saved) ? (saved as PageId) : "game1";
  });
  const go = (id: PageId) => {
    save(PAGE_KEY, id);
    setPage(id);
    window.scrollTo(0, 0);
  };
  const current = PAGES.find((p) => p.id === page)!;
  return (
    <AdminProvider value={{ view, send, adminKey: props.adminKey, operator: props.operator, clockOffset: props.clockOffset, go }}>
      <div className="adm">
        <aside className="adm-side">
          <div className="adm-brand">
            <span className="adm-brand-mark">HGT</span>
            <span className="adm-brand-sub">運営管理</span>
          </div>
          <nav className="adm-nav" aria-label="管理画面のページ">
            {GROUPS.map((g) => (
              <div key={g} className="adm-nav-group">
                <div className="adm-nav-label">{g}</div>
                {PAGES.filter((p) => p.group === g).map((p) => (
                  <button key={p.id} type="button" className={`adm-nav-item ${page === p.id ? "is-current" : ""}`} onClick={() => go(p.id)} aria-current={page === p.id ? "page" : undefined}>
                    <span className="adm-nav-icon">{p.icon}</span>
                    <span className="adm-nav-text">{p.label}</span>
                    {view.screen === p.id && <span className="adm-live" title="参加者・中継画面に表示中" />}
                    <span className="adm-nav-hint">{navHint(view, p.id)}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="adm-side-foot">
            <div>
              操作者：<b>{props.operator}</b>{" "}
              <button type="button" className="link" onClick={props.onChangeOperator}>
                変更
              </button>
            </div>
            <div className="adm-side-ops" title="管理画面を開いている人">
              接続中：{view.operators.join("・") || "-"}
            </div>
          </div>
        </aside>

        <div className="adm-main">
          <Header view={view} status={props.status} clockOffset={props.clockOffset} title={current.label} />
          <main className="adm-content">
            {page === "game1" && <Game1Page />}
            {page === "game2" && <Game2Page />}
            {page === "game3" && <Game3Page />}
            {page === "final" && <FinalPage />}
            {page === "trade" && <TradePage />}
            {page === "people" && <PeoplePage />}
            {page === "settings" && <SettingsPage />}
            {page === "history" && <HistoryPage />}
            {page === "backup" && <BackupPage />}
          </main>
        </div>
        {props.error && (
          <div className="adm-toast" role="alert">
            {props.error}
          </div>
        )}
      </div>
    </AdminProvider>
  );
}

/** メニューの右側の補足 */
function navHint(view: AdminView, id: PageId): string {
  switch (id) {
    case "game1":
      return view.game1.phase === "finished" ? (view.game1.announced ? "発表済み" : "未発表") : phaseLabel(view.game1.phase);
    case "game2":
      return phaseLabel(view.game2.phase);
    case "game3":
      return phaseLabel(view.game3.phase);
    case "final":
      return view.final.published ? "公開中" : view.final.frozen ? "集計済み" : view.medals.tradingClosed ? "取引締切" : "";
    case "trade":
      return view.final.frozen || view.medals.tradingClosed ? "締切" : view.game2.phase === "playing" ? "制限中" : "";
    case "people":
      return `${view.users.length}人`;
    default:
      return "";
  }
}

/** 今のゲームの進行状態（配信中の画面のゲーム） */
function gameStatus(view: AdminView): string {
  switch (view.screen) {
    case "game1": {
      const g = view.game1;
      if (g.runoffTargets && g.phase === "voting") return `決選投票（${g.runoffCount}回目）・投票中`;
      return `ターン ${g.turn} / ${g.totalTurns}・${g.phase === "finished" ? (g.announced ? "勝者発表済み" : "勝者確定・未発表") : phaseLabel(g.phase)}`;
    }
    case "game2": {
      const b = view.game2.battles;
      return `第${b.nextBattle}回戦 / 全${b.totalBattles}回戦・${phaseLabel(view.game2.phase)}`;
    }
    case "game3": {
      const g = view.game3;
      return `ターン ${g.turn}${g.revote ? "（再投票）" : ""}・${phaseLabel(g.phase)}・勝ち残り ${g.activeCount} 人`;
    }
    case "final":
      return view.final.published ? "総合ランキング公開中" : view.final.frozen ? "集計済み・未公開" : "未集計";
    default:
      return view.notice ? `案内：${view.notice.title}` : "";
  }
}

function ConnDot({ status }: { status: ConnectionStatus }) {
  const label = status === "open" ? "接続中" : status === "connecting" ? "接続しています" : "再接続中";
  return (
    <span className={`conn conn-${status}`}>
      <span className="conn-dot" />
      {label}
    </span>
  );
}

function Header({ view, status, clockOffset, title }: { view: AdminView; status: ConnectionStatus; clockOffset: number; title: string }) {
  return (
    <header className="adm-head">
      <div className="adm-head-row">
        <h1 className="adm-title">{title}</h1>
        <div className="adm-head-status">
          <span className="head-chip head-chip-live" title="参加者・中継画面に表示中のゲームと進行状態">
            <span className="adm-live" />
            {SCREEN_LABELS[view.screen]}
            <span className="head-chip-sub">{gameStatus(view)}</span>
          </span>
          <TimerChip view={view} clockOffset={clockOffset} />
          <ConnDot status={status} />
        </div>
        <UndoButton view={view} />
      </div>
      <div className="adm-head-row adm-head-row-2">
        <ScreenSwitch view={view} />
      </div>
    </header>
  );
}

/** 参加者・中継画面の切り替え（管理画面のページ移動とは別。選んでから「切り替える」で反映） */
function ScreenSwitch({ view }: { view: AdminView }) {
  const [target, setTarget] = useState<ScreenId>(view.screen);
  useEffect(() => setTarget(view.screen), [view.screen]);
  const { send } = useAdmin();
  return (
    <div className="screen-switch" role="group" aria-label="参加者・中継画面の切り替え">
      <span className="screen-switch-label">参加者・中継に配信する画面</span>
      <div className="seg">
        {(Object.keys(SCREEN_LABELS) as ScreenId[]).map((s) => (
          <button key={s} type="button" className={`seg-item ${target === s ? "is-selected" : ""} ${view.screen === s ? "is-live" : ""}`} onClick={() => setTarget(s)}>
            {view.screen === s && <span className="adm-live" />}
            {SCREEN_LABELS[s]}
          </button>
        ))}
      </div>
      <ActionButton variant="primary" size="sm" disabled={target === view.screen} run={() => send({ type: "flow/setScreen", screen: target }, { quiet: true })} doneText="切り替えました">
        {target === view.screen ? "配信中" : `「${SCREEN_LABELS[target]}」に切り替える`}
      </ActionButton>
      {target !== view.screen && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTarget(view.screen)}>
          選び直す
        </button>
      )}
    </div>
  );
}

function UndoButton({ view }: { view: AdminView }) {
  const { send } = useAdmin();
  const t = view.undoTarget;
  return (
    <div className="undo">
      <ArmButton
        size="sm"
        disabled={!view.canUndo}
        confirm={
          <>
            次の操作を取り消します：<b>{t?.summary ?? "直前の操作"}</b>
            {t && <span className="muted">（{t.operator ?? "名前なし"}・{new Date(t.at).toLocaleTimeString()}）</span>}
          </>
        }
        confirmLabel="取り消す"
        run={() => send(t ? { type: "admin/undo", expectSeq: t.seq } : { type: "admin/undo" }, { quiet: true })}
        doneText="取り消しました"
      >
        ↶ 取り消す
      </ArmButton>
      {view.canUndo && t && (
        <span className="undo-target" title={t.summary}>
          直前：{t.summary}
        </span>
      )}
      {!view.canUndo && <span className="undo-target muted">取り消せる操作はありません（参加者の操作の後は取り消せません）</span>}
    </div>
  );
}

const TIMER_PRESETS = [1, 3, 5, 10, 15, 25] as const;

/** 上のバーのタイマー。押すと操作パネルを開く（どのページからでも操作できる） */
function TimerChip({ view, clockOffset }: { view: AdminView; clockOffset: number }) {
  const t = view.timer;
  const remaining = useTimerRemaining(t, clockOffset);
  const [open, setOpen] = useState(false);
  const over = !!t && t.endsAt !== null && remaining === 0;
  return (
    <span className="timer-wrap">
      <button type="button" className={`head-chip timer-chip ${!t ? "is-none" : t.endsAt === null ? "is-paused" : over ? "is-over" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        ⏱ {t ? `${t.label} ${formatRemaining(remaining ?? 0)}` : "タイマーなし"}
        {t && t.endsAt === null && <span className="head-chip-sub">一時停止中</span>}
        {over && <span className="head-chip-sub">時間です（締切は運営が操作）</span>}
      </button>
      {open && <TimerPanel view={view} onClose={() => setOpen(false)} />}
    </span>
  );
}

function TimerPanel({ view, onClose }: { view: AdminView; onClose: () => void }) {
  const { send } = useAdmin();
  const t = view.timer;
  const [label, setLabel] = useState(t?.label ?? "投票締切まで");
  const [minutes, setMinutes] = useState("15");
  const start = (min: number) => send({ type: "flow/timerStart", seconds: Math.round(min * 60), label }, { quiet: true });
  return (
    <div className="timer-panel" role="dialog" aria-label="タイマーの操作">
      <div className="timer-panel-head">
        <b>タイマー</b>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          閉じる
        </button>
      </div>
      <p className="muted small">参加者・中継画面に残り時間を出します。0 になっても締切・次の回戦へは進みません（運営が操作します）。</p>
      {t && (
        <div className="row">
          {t.endsAt !== null ? (
            <ActionButton run={() => send({ type: "flow/timerPause" }, { quiet: true })}>一時停止</ActionButton>
          ) : (
            <ActionButton variant="primary" run={() => send({ type: "flow/timerResume" }, { quiet: true })}>
              再開
            </ActionButton>
          )}
          <ActionButton run={() => send({ type: "flow/timerExtend", seconds: 60 }, { quiet: true })}>＋1分</ActionButton>
          <ActionButton run={() => send({ type: "flow/timerExtend", seconds: 300 }, { quiet: true })}>＋5分</ActionButton>
          <ActionButton run={() => send({ type: "flow/timerExtend", seconds: -60 }, { quiet: true })}>−1分</ActionButton>
          <ArmButton size="md" confirm="タイマーを消します" confirmLabel="消す" run={() => send({ type: "flow/timerClear" }, { quiet: true })}>
            消す
          </ArmButton>
        </div>
      )}
      <div className="row">
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} style={{ width: 160 }} aria-label="タイマーの表示名" />
        {TIMER_PRESETS.map((m) => (
          <ActionButton key={m} size="sm" run={() => start(m)} doneText="開始">
            {m}分
          </ActionButton>
        ))}
        <input className="input input-num" type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="分" />
        <ActionButton size="sm" variant="primary" disabled={!(Number(minutes) > 0)} run={() => start(Number(minutes))} doneText="開始">
          分で開始
        </ActionButton>
      </div>
      {t && <p className="muted small">開始すると今のタイマーを置き換えます。</p>}
    </div>
  );
}
