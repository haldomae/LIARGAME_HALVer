// 管理画面。左のメニューで機能を切り替え、上のバーで全員の画面の切り替えと取り消しを行う
// 見た目は admin.css（.admin の中だけに効く）
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { Command, ResetCommand } from "../../shared/commands";
import { GAME1_DEFAULT_BALLOTS, type Game1RoomNo } from "../../shared/games/game1";
import { judgeBattle, type Game2AmountKind, type Game2GroupNo } from "../../shared/games/game2";
import { formatYen, parseYen } from "../../shared/money";
import { GRADE_LABELS, type BonusKind } from "../../shared/scoring";
import { GAME3_END_THRESHOLD, voidReason } from "../../shared/games/game3";
import type { ScreenId } from "../../shared/types";
import type { AdminUserRow, AdminView } from "../../shared/views";
import { ErrorToast, Section, SingleInputLogin, StatusBadge } from "../components/Common";
import { DuplicateGuard, confirmMessage } from "../lib/adminGuard";
import { downloadBackup, restoreBackup } from "../lib/backup";
import { useGameConnection } from "../lib/connection";
import { formatRemaining, useTimerRemaining } from "../lib/timer";
import { load, save } from "../lib/storage";
import "../admin.css";

const KEY_KEY = "liargame.adminKey";
/** 操作者の名前（操作ログに残す。権限には使わない） */
const OPERATOR_KEY = "liargame.adminOperator";
const SCREENS: { id: ScreenId; label: string }[] = [
  { id: "waiting", label: "待機画面" },
  { id: "game1", label: "英雄ゲーム" },
  { id: "game2", label: "密輸ゲーム" },
  { id: "game3", label: "少数決" },
  { id: "final", label: "最終結果" },
];

export function AdminPage() {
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
        label="名前（操作ログに残ります。例：佐藤）"
        onSubmit={(name) => {
          save(OPERATOR_KEY, name);
          setOperator(name);
        }}
      />
    );
  }
  const view = conn.view;
  return (
    <div className="admin">
      {view ? (
        <AdminBody
          view={view}
          send={conn.send}
          status={<StatusBadge status={conn.status} />}
          adminKey={key}
          operator={operator}
          clockOffset={conn.clockOffset}
          onChangeOperator={() => {
            save(OPERATOR_KEY, null);
            setOperator(null);
          }}
        />
      ) : (
        <div className="admin-loading">
          <StatusBadge status={conn.status} /> 読み込み中…
        </div>
      )}
      <ErrorToast message={conn.error} />
    </div>
  );
}

type Send = (c: Command) => void;

/** 敗退者なら "eliminated"（色で見分けるためのクラス名） */
const elimClass = (view: AdminView, id: string) => (view.users.find((u) => u.id === id)?.status === "eliminated" ? "eliminated" : "");

/** ユーザーの並び順。order：登録順 / 有効が先 / 敗退が先（同じ状態の中は登録順） */
type StatusOrder = "registered" | "activeFirst" | "eliminatedFirst";
const sortByStatus = (users: AdminUserRow[], order: StatusOrder) => {
  if (order === "registered") return users;
  const rank = (u: AdminUserRow) => ((u.status === "active") === (order === "activeFirst") ? 0 : 1);
  return [...users].sort((a, b) => rank(a) - rank(b)); // sort は安定なので、同じ状態の中は登録順のまま
};
const STATUS_ORDER_LABELS: Record<StatusOrder, string> = { registered: "登録順", activeFirst: "有効が先", eliminatedFirst: "敗退が先" };
const NEXT_STATUS_ORDER: Record<StatusOrder, StatusOrder> = { registered: "activeFirst", activeFirst: "eliminatedFirst", eliminatedFirst: "registered" };

/** 管理画面のメニュー。選んだものはブラウザに保存し、リロードしても同じものを開く */
const TABS = [
  { id: "ops", label: "進行・タイマー", icon: "⏱️", group: "進行" },
  { id: "users", label: "ユーザー", icon: "👥", group: "参加者" },
  { id: "medals", label: "メダル", icon: "🪙", group: "参加者" },
  { id: "game1", label: "英雄ゲーム", icon: "🗳️", group: "ゲーム" },
  { id: "game2", label: "密輸ゲーム", icon: "💰", group: "ゲーム" },
  { id: "game3", label: "少数決", icon: "⚖️", group: "ゲーム" },
  { id: "final", label: "最終結果", icon: "🏆", group: "ゲーム" },
  { id: "missions", label: "ミッション", icon: "🎯", group: "ゲーム" },
  { id: "scoring", label: "得点ルール", icon: "🧮", group: "設定" },
  { id: "rules", label: "ルール", icon: "📖", group: "設定" },
  { id: "logs", label: "操作ログ", icon: "🕒", group: "設定" },
  { id: "reset", label: "リセット", icon: "⚠️", group: "設定" },
] as const;
const TAB_GROUPS = ["進行", "参加者", "ゲーム", "設定"] as const;
type TabId = (typeof TABS)[number]["id"];
const TAB_KEY = "liargame.adminTab";

/** ゲームのフェーズの表示名 */
const PHASE_LABELS: Record<string, string> = {
  setup: "準備中",
  question: "質問入力",
  voting: "投票中",
  closed: "締切",
  result: "結果発表",
  playing: "進行中",
  finished: "終了",
};
const phaseLabel = (phase: string) => PHASE_LABELS[phase] ?? phase;

/**
 * フェーズを直接切り替える欄（操作を間違えたときの修正用）。
 * 普段の進行ボタンと並ぶと区別しにくいので、折りたたんで下に置き、切り替える前に確認する。
 */
function PhaseFixer<P extends string>({
  phases,
  current,
  onChange,
  note,
}: {
  phases: readonly P[];
  current: P;
  onChange: (phase: P) => void;
  /** 進行ボタンとの違い（そのゲームで変わらないもの）の説明 */
  note: string;
}) {
  return (
    <details>
      <summary>フェーズを直接変更（操作を間違えたときの修正用）</summary>
      <p className="muted">通常は上の進行ボタンを使ってください。ここではフェーズだけが切り替わり、{note}</p>
      <div>
        現在：<b>{phaseLabel(current)}</b>{" "}
        <PhaseSwitch phases={phases} current={current} onChange={onChange} confirmSuffix="（修正用の操作です）" />
      </div>
    </details>
  );
}

/** フェーズの切り替えボタン（日本語の表示名。今のフェーズは強調して押せなくし、押す前に確認する） */
function PhaseSwitch<P extends string>({
  phases,
  current,
  onChange,
  confirmSuffix = "",
}: {
  phases: readonly P[];
  current: P;
  onChange: (phase: P) => void;
  confirmSuffix?: string;
}) {
  return (
    <span className="segmented">
      {phases.map((p) => (
        <button
          key={p}
          className={current === p ? "active" : ""}
          disabled={current === p}
          title={current === p ? "今のフェーズ" : `「${phaseLabel(p)}」に切り替える`}
          onClick={() => confirm(`フェーズを「${phaseLabel(p)}」に変更しますか？${confirmSuffix}`) && onChange(p)}
        >
          {phaseLabel(p)}
        </button>
      ))}
    </span>
  );
}

/** メニューの右側に出す補足（人数・フェーズなど） */
function tabHint(view: AdminView, id: TabId): string {
  switch (id) {
    case "users":
      return `${view.users.length}人`;
    case "game1":
      if (view.game1.phase === "finished") return view.game1.announced ? "発表済み" : "未発表";
      return PHASE_LABELS[view.game1.phase] ?? view.game1.phase;
    case "game2":
      return PHASE_LABELS[view.game2.phase] ?? view.game2.phase;
    case "game3":
      return PHASE_LABELS[view.game3.phase] ?? view.game3.phase;
    case "final":
      return view.final.frozen ? `発表 ${view.final.revealedSteps}/${view.final.totalSteps}` : "";
    case "logs":
      return String(view.logs.length);
    default:
      return "";
  }
}

function AdminBody(props: {
  view: AdminView;
  send: Send;
  status: ReactNode;
  adminKey: string;
  operator: string;
  onChangeOperator: () => void;
  clockOffset: number;
}) {
  const { view, status } = props;
  // 二重処理の防止と、影響の大きい操作の確認は、すべての操作に共通してここで行う
  const guard = useRef(new DuplicateGuard());
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const send: Send = (c) => {
    const message = confirmMessage(c, view);
    if (message && !confirm(`${message}\n\n実行しますか？`)) return;
    if (!guard.current.allow(c)) {
      setNotice("同じ操作が続けて送られたため、2回目を止めました（二重処理の防止）");
      return;
    }
    props.send(c);
  };
  const undo = () => {
    const t = view.undoTarget;
    const detail = t ? `${t.summary}\n（${t.operator ?? "名前なし"}・${new Date(t.at).toLocaleTimeString()}）` : "直前の操作";
    if (!confirm(`次の操作を取り消して、その前の状態に戻します。\n\n${detail}\n\n取り消しますか？`)) return;
    send(t ? { type: "admin/undo", expectSeq: t.seq } : { type: "admin/undo" });
  };
  const [tab, setTab] = useState<TabId>(() => {
    const saved = load(TAB_KEY);
    return TABS.some((t) => t.id === saved) ? (saved as TabId) : "users";
  });
  const select = (id: TabId) => {
    save(TAB_KEY, id);
    setTab(id);
  };
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <>
      <aside className="admin-side">
        <div className="admin-brand">
          <div className="admin-brand-title">HGT</div>
          <div className="admin-brand-sub">管理画面 {status}</div>
          <div className="admin-operator">
            操作者：<b>{props.operator}</b>
            <button className="link" onClick={props.onChangeOperator}>
              変更
            </button>
          </div>
          <div className="admin-operators" title="管理画面を開いている人">
            接続中：{view.operators.join("・") || "-"}
          </div>
        </div>
        <nav className="admin-nav">
          {TAB_GROUPS.map((g) => (
            <div key={g} className="admin-nav-group">
              <div className="admin-nav-label">{g}</div>
              {TABS.filter((t) => t.group === g).map((t) => (
                <button key={t.id} className={`admin-nav-item ${tab === t.id ? "selected" : ""}`} onClick={() => select(t.id)}>
                  <span className="admin-nav-icon">{t.icon}</span>
                  <span className="admin-nav-text">{t.label}</span>
                  {view.screen === t.id && <span className="admin-live" title="プレイヤーに表示中" />}
                  <span className="admin-nav-hint">{tabHint(view, t.id)}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="admin-main">
        {/* 全員の画面の切り替えと取り消しは、どのメニューからでも使えるように上に固定する */}
        <div className="admin-topbar">
          <div className="admin-topbar-title">
            <span className="admin-page-icon">{current.icon}</span>
            {current.label}
          </div>
          <div className="admin-screen-switch" role="group" aria-label="全員の画面を切り替え">
            <span className="admin-screen-label">プレイヤーの画面</span>
            <div className="segmented">
              {SCREENS.map((s) => (
                <button key={s.id} className={view.screen === s.id ? "active" : ""} onClick={() => send({ type: "flow/setScreen", screen: s.id })}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {view.timer && <AdminTimerBadge timer={view.timer} clockOffset={props.clockOffset} onClick={() => select("ops")} />}
          <div className="admin-undo-wrap">
            <button className="admin-undo" disabled={!view.canUndo} onClick={undo}>
              ↶ 取り消す
            </button>
            {view.undoTarget && (
              <span className="admin-undo-target" title={view.undoTarget.summary}>
                直前：{view.undoTarget.summary}（{view.undoTarget.operator ?? "名前なし"}）
              </span>
            )}
          </div>
        </div>

        <div className="admin-content">

      {tab === "users" && <UsersSection view={view} send={send} />}
      {tab === "medals" && <MedalsSection view={view} send={send} />}
      {tab === "game1" && <Game1Section view={view} send={send} />}
      {tab === "game2" && <Game2Section view={view} send={send} />}
      {tab === "game3" && <Game3Section view={view} send={send} />}
      {tab === "final" && <FinalSection view={view} send={send} />}
      {tab === "reset" && (
        <>
          <BackupSection adminKey={props.adminKey} operator={props.operator} />
          <ResetSection send={send} />
        </>
      )}
      {tab === "rules" && <RulesSection view={view} send={send} />}
      {tab === "ops" && <OpsSection view={view} send={send} clockOffset={props.clockOffset} />}
      {tab === "scoring" && <ScoringSection view={view} send={send} />}
      {tab === "missions" && <MissionsSection view={view} send={send} />}
      {tab === "logs" && (
        <Section title="操作ログ（新しい順）">
          <table>
            <tbody>
              {view.logs.map((l) => (
                <tr key={l.seq}>
                  <td className="muted nowrap">{new Date(l.at).toLocaleTimeString()}</td>
                  <td className="muted nowrap">{l.operator ?? (l.actor === "admin" ? "-" : l.actor)}</td>
                  <td>{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {view.logs.length === 0 && <p className="muted">まだ操作はありません</p>}
        </Section>
      )}
        </div>
      </div>
      <ErrorToast message={notice} />
    </>
  );
}

/** 最終結果：今のメダルの状況から勝者の候補を出し、勝者を確定・追加・変更する */
function FinalSection({ view, send }: { view: AdminView; send: Send }) {
  const f = view.final;
  const unit = f.scoring === "points" ? "点" : "枚";
  const [tiePick, setTiePick] = useState<Set<string>>(new Set());
  const rows = f.frozen ?? f.preview;
  const awardIds = new Set(f.awardees.map((r) => r.id));
  return (
    <>
      <Section title="最終結果（TOP5）">
        <p className="muted">
          ゲーム終了時に持っている有効なメダルの{f.scoring === "points" ? "得点" : "枚数"}で順位を決めます（勝ち残ったゲームによる優先はなし）。0{unit}の人は表彰の対象外です。
          「最終集計」でその時点の順位を固定し、5位から1位に向けて1つずつ発表します。発表前の順位は参加者・中継画面に送りません。
        </p>
        <div>
          表彰の対象：
          <label>
            <input type="radio" name="final-include" checked={f.includeEliminated} disabled={!!f.frozen} onChange={() => send({ type: "final/setIncludeEliminated", include: true })} />
            敗退者を含める
          </label>
          <label>
            <input type="radio" name="final-include" checked={!f.includeEliminated} disabled={!!f.frozen} onChange={() => send({ type: "final/setIncludeEliminated", include: false })} />
            勝ち残りのみ
          </label>
        </div>
        <div className={`announce ${f.frozen ? (f.revealedSteps >= f.totalSteps && f.totalSteps > 0 ? "is-done" : "is-pending") : ""}`}>
          <span className="announce-state">
            {!f.frozen
              ? "未集計（下は今の順位の目安。メダルの移動で変わります）"
              : `集計済み（${new Date(f.frozenAt ?? 0).toLocaleTimeString()}）・発表 ${f.revealedSteps} / ${f.totalSteps}`}
          </span>
          {!f.frozen ? (
            <button
              className="primary announce-btn"
              onClick={() => confirm(`今の${f.scoring === "points" ? "得点" : "メダルの枚数"}で最終順位を固定しますか？\n固定した後のメダルの移動は、順位に反映されません。`) && send({ type: "final/freeze" })}
            >
              最終集計（順位を固定）
            </button>
          ) : (
            <>
              <button
                className="primary announce-btn"
                disabled={f.nextRank === null}
                onClick={() => confirm(`${f.nextRank}位を発表しますか？\n全員の画面に一斉に表示されます。`) && send({ type: "final/revealNext" })}
              >
                {f.nextRank !== null ? `${f.nextRank}位を発表` : f.tie && !f.tie.resolved ? "先に抽選の結果を入力" : "すべて発表済み"}
              </button>
              <button disabled={f.revealedSteps === 0} onClick={() => confirm("発表を最初からやり直しますか？（参加者・中継画面の発表がすべて消えます）") && send({ type: "final/revealReset" })}>
                発表をやり直す
              </button>
              <button onClick={() => confirm("最終集計を取り消しますか？（発表もすべて取り消し、順位の固定を解除します）") && send({ type: "final/unfreeze" })}>集計を取り消す</button>
            </>
          )}
        </div>
        {f.tie && (
          <div className="subcard">
            <b className="invalid-text">
              {f.tie.candidates[0]?.rank}位に {f.tie.candidates.length} 人の同点があり、表彰枠が残り {f.tie.seats} 人です。運営立ち会いの抽選で決めて入力してください。
            </b>
            <div>
              {f.tie.candidates.map((c) => (
                <label key={c.id} style={{ marginRight: 12, whiteSpace: "nowrap" }}>
                  <input
                    type="checkbox"
                    checked={f.tie!.resolved ? f.tie!.resolved.includes(c.id) : tiePick.has(c.id)}
                    disabled={!!f.tie!.resolved && f.revealedSteps > 0}
                    onChange={() => {
                      const next = new Set(f.tie!.resolved ?? tiePick);
                      if (next.has(c.id)) next.delete(c.id);
                      else next.add(c.id);
                      setTiePick(next);
                    }}
                  />
                  {c.name}（{c.score}
                  {unit}）
                </label>
              ))}
            </div>
            <button
              disabled={tiePick.size !== f.tie.seats || f.revealedSteps > 0}
              onClick={() =>
                confirm(`抽選の結果、次の人を表彰しますか？\n${f.tie!.candidates.filter((c) => tiePick.has(c.id)).map((c) => c.name).join("、")}`) &&
                send({ type: "final/setTieBreak", userIds: [...tiePick] })
              }
            >
              抽選の結果を入力（{tiePick.size} / {f.tie.seats} 人）
            </button>
            {f.tie.resolved && <span className="muted">　入力済み：{f.tie.candidates.filter((c) => f.tie!.resolved!.includes(c.id)).map((c) => c.name).join("、")}</span>}
          </div>
        )}
        <table>
          <thead>
            <tr>
              <th>順位</th>
              <th>名前</th>
              <th>{f.scoring === "points" ? "得点" : "有効メダル"}</th>
              {f.scoring === "points" && <th>有効メダル</th>}
              <th>状態</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 30).map((r) => (
              <tr key={r.id} className={r.active ? "" : "eliminated"}>
                <td>{r.rank}位</td>
                <td>
                  <b>{r.name}</b>
                </td>
                <td>
                  {r.score}
                  {unit}
                </td>
                {f.scoring === "points" && <td>{r.validCount}枚</td>}
                <td>{r.active ? "勝ち残り" : "敗退"}</td>
                <td>{f.frozen && awardIds.has(r.id) ? "🏆 表彰" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted">1{unit}以上の人がいません</p>}
        {rows.length > 30 && <p className="muted">ほか {rows.length - 30} 人</p>}
      </Section>
    </>
  );
}

/**
 * 勝者の発表（確定とは別の操作）。発表前は「確定済み・未発表」、発表後は「発表済み」を表示する
 * 発表は全員の画面に一斉に出る操作なので、押す前に確認する
 */
function AnnouncePanel(props: {
  settled: boolean;
  announced: boolean;
  winners: string[];
  onAnnounce: () => void;
  onCancel: () => void;
  cancelConfirm?: string;
  /** 発表を取り消せない理由（取り消せるなら null） */
  cancelBlockedReason?: string | null;
  note: string;
}) {
  const { settled, announced } = props;
  return (
    <div className={`announce ${announced ? "is-done" : settled ? "is-pending" : ""}`}>
      <span className="announce-state">{announced ? "📣 発表済み" : settled ? "🔒 確定済み・未発表" : "未確定"}</span>
      {settled && <span>勝者 {props.winners.length} 人</span>}
      {!announced && (
        <button
          className="primary announce-btn"
          disabled={!settled}
          title={settled ? "" : "先に勝者を確定してください"}
          onClick={() => confirm(`勝者 ${props.winners.length} 人を発表しますか？\n全員の画面に一斉に表示されます。\n${props.winners.join("、")}`) && props.onAnnounce()}
        >
          勝者を発表する
        </button>
      )}
      {announced && (
        <button
          disabled={!!props.cancelBlockedReason}
          title={props.cancelBlockedReason ?? ""}
          onClick={() => confirm(props.cancelConfirm ?? "発表を取り消しますか？（参加者・投影用画面は「まもなく発表します」に戻ります）") && props.onCancel()}
        >
          発表を取り消す
        </button>
      )}
      {announced && props.cancelBlockedReason && <span className="invalid-text announce-blocked">{props.cancelBlockedReason}</span>}
      <span className="announce-note">{props.note}</span>
    </div>
  );
}

/** シークレットミッション（任意機能。OFF のときは参加者・中継画面に何も出ない） */
function MissionsSection({ view, send }: { view: AdminView; send: Send }) {
  const m = view.missions;
  const [edit, setEdit] = useState<{ id?: string; title: string; detail: string }>({ title: "", detail: "" });
  const [filter, setFilter] = useState<"all" | "achieved" | "unpublished">("all");
  const title = (id: string | null) => m.catalog.find((c) => c.id === id)?.title ?? "-";
  const rows = m.rows.filter((r) => (filter === "achieved" ? r.achieved : filter === "unpublished" ? r.achieved && !r.published : true));
  const assigned = m.rows.filter((r) => r.missionId).length;
  const achieved = m.rows.filter((r) => r.achieved).length;
  return (
    <>
      <Section title="シークレットミッション（任意機能）">
        <div className={`announce ${m.enabled ? "is-done" : ""}`}>
          <span className="announce-state">{m.enabled ? "ON（参加者に自分のミッションを表示中）" : "OFF（参加者・中継画面には何も出ません）"}</span>
          <button
            className={m.enabled ? "" : "primary announce-btn"}
            onClick={() => confirm(m.enabled ? "シークレットミッションを OFF にしますか？（参加者・中継画面から消えます。記録は残ります）" : "シークレットミッションを ON にしますか？") && send({ type: "missions/setEnabled", enabled: !m.enabled })}
          >
            {m.enabled ? "OFF にする" : "ON にする"}
          </button>
          <span className="announce-note">
            達成は運営が確認して記録します（自動判定はしません）。報酬は「得点ルール」で設定します（0点なら称号のみ。ポイント制のときだけ得点に足します）。割り当て {assigned} 人・達成 {achieved} 人
          </span>
        </div>
        <div className="announce">
          <span className="announce-state">未公開の達成：{m.unpublished} 人</span>
          <button
            className="primary announce-btn"
            disabled={m.unpublished === 0}
            onClick={() => confirm(`未公開の達成 ${m.unpublished} 人を公開しますか？\n中継画面に、今のゲーム・ターンの結果と一緒に表示されます。`) && send({ type: "missions/publish" })}
          >
            まとめて公開
          </button>
          <span className="announce-note">各ターンの結果発表と同じタイミングで公開すると、中継画面のランキングの下に表示されます。</span>
        </div>
      </Section>
      <Section title="お題">
        <table>
          <tbody>
            {m.catalog.map((c) => (
              <tr key={c.id}>
                <td>
                  <b>{c.title}</b>
                </td>
                <td>{c.detail}</td>
                <td className="nowrap">
                  <button onClick={() => setEdit({ id: c.id, title: c.title, detail: c.detail })}>編集</button>
                  <button onClick={() => confirm(`お題「${c.title}」を削除しますか？（割り当ても解除します）`) && send({ type: "missions/remove", id: c.id })}>削除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          名前 <input value={edit.title} placeholder="例：ネゴシエーター" onChange={(e) => setEdit({ ...edit, title: e.target.value })} style={{ width: 160 }} />
          内容 <input value={edit.detail} placeholder="例：3人以上と交渉する" onChange={(e) => setEdit({ ...edit, detail: e.target.value })} style={{ width: 280 }} />
          <button
            onClick={() => {
              send({ type: "missions/upsert", ...(edit.id ? { id: edit.id } : {}), title: edit.title, detail: edit.detail });
              setEdit({ title: "", detail: "" });
            }}
          >
            {edit.id ? "編集を保存" : "お題を追加"}
          </button>
          {edit.id && <button onClick={() => setEdit({ title: "", detail: "" })}>やめる</button>}
        </div>
      </Section>
      <Section title="割り当てと達成">
        <div>
          <button onClick={() => confirm("まだ割り当てていない人に、ランダムにミッションを割り当てますか？") && send({ type: "missions/assignRandom", overwrite: false })}>
            未割り当ての人にランダムに割り当て
          </button>
          <button onClick={() => confirm("全員のミッションをランダムに割り当て直しますか？（達成済みの人は変わりません）") && send({ type: "missions/assignRandom", overwrite: true })}>
            全員を割り当て直す
          </button>
          ｜表示：
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">全員</option>
            <option value="achieved">達成した人</option>
            <option value="unpublished">未公開の達成</option>
          </select>
        </div>
        <table>
          <thead>
            <tr>
              <th>名前</th>
              <th>ミッション</th>
              <th>達成</th>
              <th>公開</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className={r.active ? "" : "eliminated"}>
                <td>{r.name}</td>
                <td>
                  <select value={r.missionId ?? ""} disabled={r.achieved} onChange={(e) => send({ type: "missions/assign", userId: r.userId, missionId: e.target.value || null })}>
                    <option value="">（なし）</option>
                    {m.catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {r.achieved ? (
                    <button onClick={() => confirm(`${r.name} の達成を取り消しますか？`) && send({ type: "missions/achieve", userId: r.userId, achieved: false })}>✓ 達成（取り消す）</button>
                  ) : (
                    <button
                      disabled={!r.missionId}
                      onClick={() => confirm(`${r.name} のミッション「${title(r.missionId)}」の達成を記録しますか？`) && send({ type: "missions/achieve", userId: r.userId, achieved: true })}
                    >
                      達成を記録
                    </button>
                  )}
                </td>
                <td>
                  {r.published ? (
                    <button onClick={() => send({ type: "missions/unpublish", userId: r.userId })}>公開中（取り消す）</button>
                  ) : r.achieved ? (
                    <span className="muted">未公開</span>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </>
  );
}

const BONUS_LABELS: Record<BonusKind, string> = {
  none: "ボーナスなし",
  fixed: "他人が発行したメダル1枚ごとに固定ポイントを足す",
  multiplier: "他人が発行したメダルの価値を倍にする",
  collection: "違う発行者のメダルを1種類集めるごとにポイントを足す",
};

/** 得点のルール（有効メダル枚数制／メダル価値・ポイント制）。リハーサルで調整し、本番前に固定する */
function ScoringSection({ view, send }: { view: AdminView; send: Send }) {
  const cur = view.scoring;
  const [form, setForm] = useState(() => ({
    mode: cur.mode,
    grades: { ...cur.grades },
    bonus: { ...cur.bonus },
    missionPoints: cur.missionPoints,
  }));
  const num = (v: string) => (v === "" ? 0 : Number(v));
  const locked = cur.locked;
  const points = form.mode === "points";
  return (
    <Section title="得点ルール（最終順位の集計方式）">
      <div className={`announce ${locked ? "is-done" : "is-pending"}`}>
        <span className="announce-state">
          現在：{cur.mode === "count" ? "有効メダル枚数制" : "メダル価値・ポイント制"}
          {cur.mode === "points" && `（ボーナス：${BONUS_LABELS[cur.bonus.kind]}）`}
          {locked ? "・本番用に固定中" : "・調整中"}
        </span>
        <button
          className={locked ? "" : "primary announce-btn"}
          onClick={() =>
            confirm(locked ? "得点ルールの固定を解除しますか？" : "今の得点ルールを本番用に固定しますか？（固定中は変更できません）") &&
            send({ type: "scoring/lock", locked: !locked })
          }
        >
          {locked ? "固定を解除" : "本番用に固定"}
        </button>
        <span className="announce-note">
          初期値は有効メダル枚数制（交換ボーナスなし）です。ポイント制をやめれば、従来どおり有効なメダルの枚数で順位が決まります。リハーサルで調整し、本番開始前に固定してください。
        </span>
      </div>
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
        <div>
          集計方式：
          <label>
            <input type="radio" name="scoring-mode" checked={form.mode === "count"} onChange={() => setForm({ ...form, mode: "count" })} />
            有効メダル枚数制（有効なメダル1枚＝1点）
          </label>
          <label>
            <input type="radio" name="scoring-mode" checked={form.mode === "points"} onChange={() => setForm({ ...form, mode: "points" })} />
            メダル価値・ポイント制
          </label>
        </div>
        {points && (
          <>
            <p className="muted">グレードは、メダルの発行者の勝ち残り状況で決まります（今持っている人ではありません）。発行者が敗退したメダルは0点です。</p>
            <div className="grid2">
              {(["standard", "bronze", "silver", "gold"] as const).map((g) => (
                <label key={g}>
                  {GRADE_LABELS[g]}（{{ standard: "ゲーム開始時", bronze: "英雄ゲーム突破", silver: "密輸ゲーム突破", gold: "少数決突破" }[g]}）
                  <input type="number" step="0.5" value={form.grades[g]} onChange={(e) => setForm({ ...form, grades: { ...form.grades, [g]: num(e.target.value) } })} />
                </label>
              ))}
            </div>
            <div>
              交換ボーナス：
              <select value={form.bonus.kind} onChange={(e) => setForm({ ...form, bonus: { ...form.bonus, kind: e.target.value as BonusKind } })}>
                {(Object.keys(BONUS_LABELS) as BonusKind[]).map((k) => (
                  <option key={k} value={k}>
                    {BONUS_LABELS[k]}
                  </option>
                ))}
              </select>
              {form.bonus.kind !== "none" && (
                <>
                  ｜数値 <input type="number" step="0.5" value={form.bonus.value} onChange={(e) => setForm({ ...form, bonus: { ...form.bonus, value: num(e.target.value) } })} style={{ width: 70 }} />
                  {form.bonus.kind === "multiplier" ? "倍" : "点"}
                  ｜上限 <input type="number" value={form.bonus.cap} onChange={(e) => setForm({ ...form, bonus: { ...form.bonus, cap: num(e.target.value) } })} style={{ width: 70 }} />
                  点（0 は上限なし）
                </>
              )}
            </div>
            <p className="muted">
              ボーナスは「今持っているメダル」から計算するので、同じメダルを何度交換しても増えません。無効なメダルにはボーナスを付けません。上限を設けると、交換だけで順位が決まるのを防げます。
            </p>
            <div>
              ミッション達成の報酬：
              <input type="number" step="0.5" value={form.missionPoints} onChange={(e) => setForm({ ...form, missionPoints: num(e.target.value) })} style={{ width: 70 }} />
              点（0 なら称号のみ。シークレットミッションが ON のときだけ）
            </div>
          </>
        )}
        <button className="primary" onClick={() => confirm("この得点ルールに変更しますか？") && send({ type: "scoring/set", settings: form })}>
          この内容で設定
        </button>
      </fieldset>
    </Section>
  );
}

/** 上のバーに出す小さなタイマー（押すと「進行・タイマー」を開く） */
function AdminTimerBadge({ timer, clockOffset, onClick }: { timer: NonNullable<AdminView["timer"]>; clockOffset: number; onClick: () => void }) {
  const remaining = useTimerRemaining(timer, clockOffset) ?? 0;
  return (
    <button className={`admin-timer ${timer.endsAt === null ? "is-paused" : remaining === 0 ? "is-over" : ""}`} onClick={onClick} title="タイマーを操作する">
      ⏱ {timer.label} {formatRemaining(remaining)}
      {timer.endsAt === null && "（停止中）"}
    </button>
  );
}

const TIMER_PRESETS = [1, 3, 5, 10, 15, 20, 30] as const;

/** 進行・タイマー・案内 */
function OpsSection({ view, send, clockOffset }: { view: AdminView; send: Send; clockOffset: number }) {
  const t = view.timer;
  const remaining = useTimerRemaining(t, clockOffset);
  const [label, setLabel] = useState("投票締切まで");
  const [minutes, setMinutes] = useState("5");
  const [notice, setNotice] = useState(() => view.notice ?? { kind: "waiting" as const, title: "", body: "", next: "", startAt: "" });
  const start = (min: number) => send({ type: "flow/timerStart", seconds: Math.round(min * 60), label });
  return (
    <>
      <Section title="タイマー">
        <p className="muted">残り時間は参加者・中継画面に表示されます。0 になっても自動では締め切りません（締切は各ゲームの画面で操作してください）。</p>
        <div className={`announce ${t ? (t.endsAt === null ? "is-pending" : "is-done") : ""}`}>
          <span className="announce-state" style={{ fontSize: 22 }}>
            {t ? `${t.label}　${formatRemaining(remaining ?? 0)}${t.endsAt === null ? "（一時停止中）" : remaining === 0 ? "（時間です）" : ""}` : "タイマーなし"}
          </span>
          {t && (
            <>
              {t.endsAt !== null ? <button onClick={() => send({ type: "flow/timerPause" })}>一時停止</button> : <button className="primary" onClick={() => send({ type: "flow/timerResume" })}>再開</button>}
              <button onClick={() => send({ type: "flow/timerExtend", seconds: 60 })}>＋1分</button>
              <button onClick={() => send({ type: "flow/timerExtend", seconds: 300 })}>＋5分</button>
              <button onClick={() => send({ type: "flow/timerExtend", seconds: -60 })}>−1分</button>
              <button onClick={() => confirm("タイマーを消しますか？") && send({ type: "flow/timerClear" })}>消す</button>
            </>
          )}
        </div>
        <div>
          表示名 <input value={label} onChange={(e) => setLabel(e.target.value)} style={{ width: 160 }} />
          ｜{" "}
          {TIMER_PRESETS.map((m) => (
            <button key={m} onClick={() => (!t || confirm("今のタイマーを置き換えて、新しく始めますか？")) && start(m)}>
              {m}分
            </button>
          ))}
          ｜ <input type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} style={{ width: 60 }} />分
          <button onClick={() => (!t || confirm("今のタイマーを置き換えて、新しく始めますか？")) && start(Number(minutes))}>開始</button>
        </div>
      </Section>
      <Section title="待機・休憩・移動の案内">
        <p className="muted">中継画面（待機画面）と参加者の待機画面に表示します。重要な案内は、ほかの情報より優先して大きく出ます。</p>
        <div>
          種類：
          {(["waiting", "break", "move"] as const).map((k) => (
            <label key={k} style={{ marginRight: 12 }}>
              <input type="radio" name="notice-kind" checked={notice.kind === k} onChange={() => setNotice({ ...notice, kind: k })} />
              {{ waiting: "待機", break: "休憩", move: "移動" }[k]}
            </label>
          ))}
        </div>
        <div className="grid2">
          <label>
            見出し（必須）
            <input value={notice.title} placeholder="例：昼食休憩" onChange={(e) => setNotice({ ...notice, title: e.target.value })} />
          </label>
          <label>
            次のゲーム
            <input value={notice.next} placeholder="例：密輸ゲーム" onChange={(e) => setNotice({ ...notice, next: e.target.value })} />
          </label>
          <label>
            開始予定
            <input value={notice.startAt} placeholder="例：13:30" onChange={(e) => setNotice({ ...notice, startAt: e.target.value })} />
          </label>
          <label>
            補足
            <input value={notice.body} placeholder="例：13:25までに大会議室へ移動してください" onChange={(e) => setNotice({ ...notice, body: e.target.value })} />
          </label>
        </div>
        <button className="primary" onClick={() => send({ type: "flow/setNotice", notice })}>
          この案内を表示
        </button>
        <button disabled={!view.notice} onClick={() => send({ type: "flow/clearNotice" })}>
          案内を消す
        </button>
        {view.notice && (
          <p>
            表示中：<b>{view.notice.title}</b> {view.notice.next && `／次：${view.notice.next}`} {view.notice.startAt && `／${view.notice.startAt} 開始予定`}
          </p>
        )}
      </Section>
    </>
  );
}

/** バックアップ：今の状態をファイルに保存する／保存したファイルから戻す */
function BackupSection({ adminKey, operator }: { adminKey: string; operator: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await task());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "失敗しました");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="バックアップ">
      <p className="muted">各ゲームの終了時など、区切りごとに保存してください。復元すると、今の状態は「取り消す」で戻せます（操作ログは残ります）。</p>
      <button className="primary" disabled={busy} onClick={() => void run(() => downloadBackup(adminKey))}>
        今の状態をファイルに保存
      </button>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!confirm(`「${f.name}」の内容で、全員の状態（ユーザー・メダル・全ゲーム）を置き換えます。\n\n今の状態は「取り消す」で戻せます。復元しますか？`)) return;
          void run(() => restoreBackup(adminKey, operator, f));
        }}
      />
      <button disabled={busy} onClick={() => file.current?.click()}>
        ファイルから復元
      </button>
      {message && <p className="muted">{message}</p>}
    </Section>
  );
}

const RESETS: { command: ResetCommand; label: string; detail: string; danger?: boolean }[] = [
  { command: { type: "reset/game", game: "game1" }, label: "英雄ゲームをリセット", detail: "部屋・票数・得票・勝者などを初期状態に戻します。敗退・有効の状態は変わりません。" },
  { command: { type: "reset/game", game: "game2" }, label: "密輸ゲームをリセット", detail: "グループ・金額・勝利グループなどを初期状態に戻します。敗退・有効の状態は変わりません。" },
  { command: { type: "reset/game", game: "game3" }, label: "少数決をリセット", detail: "オーナー・質問・投票・結果・勝ち残りなどを初期状態に戻します。敗退・有効の状態は変わりません。" },
  { command: { type: "reset/logs" }, label: "操作ログをリセット", detail: "操作ログをすべて消します。" },
  {
    command: { type: "reset/users" },
    label: "ユーザーの登録状況をリセット",
    detail: "全ユーザーを削除し、メダル・全ゲーム・最終結果のデータも消します。接続中のプレイヤーは切断されます。ルール・初期枚数・操作ログは残ります。",
    danger: true,
  },
  { command: { type: "reset/all" }, label: "すべての設定をリセット", detail: "ユーザー・メダル・全ゲーム・最終結果・ルール・初期枚数・操作ログをすべて消し、最初の状態に戻します。", danger: true },
];

function ResetSection({ send }: { send: Send }) {
  const run = (r: (typeof RESETS)[number]) => {
    const message = `【${r.label}】
${r.detail}

データは保存先から完全に削除されます。「直前の操作を取り消す」でも元に戻せません。実行しますか？`;
    if (!confirm(message)) return;
    // 影響の大きいリセットは、もう一度確認する
    if (r.danger && !confirm(`本当に「${r.label}」を実行しますか？この操作は元に戻せません。`)) return;
    send(r.command);
  };
  return (
    <Section title="リセット（実行するとデータは完全に削除され、取り消しできません）">
      <table>
        <tbody>
          {RESETS.map((r) => (
            <tr key={r.label}>
              <td style={{ whiteSpace: "nowrap" }}>
                <button className={r.danger ? "danger" : ""} onClick={() => run(r)}>
                  {r.label}
                </button>
              </td>
              <td className="muted">{r.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function RulesSection({ view, send }: { view: AdminView; send: Send }) {
  return (
    <Section title="ルール（プレイヤーが右上の［ルール］ボタンで見る文章。今表示中の画面のルールが出る）">
      {SCREENS.map((s) => (
        // 保存後にサーバーの内容で入力欄を作り直す
        <RuleEditor key={`${s.id}:${view.rules[s.id].title}:${view.rules[s.id].body}`} screen={s.id} label={s.label} rule={view.rules[s.id]} send={send} />
      ))}
    </Section>
  );
}

function RuleEditor({ screen, label, rule, send }: { screen: ScreenId; label: string; rule: AdminView["rules"][ScreenId]; send: Send }) {
  const [title, setTitle] = useState(rule.title);
  const [body, setBody] = useState(rule.body);
  const dirty = title !== rule.title || body !== rule.body;
  return (
    <div className="subcard">
      <b>{label}</b> {rule.edited ? <span className="tag">変更済み</span> : <span className="muted">（初期値）</span>}
      <div>
        見出し <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: 300 }} />
      </div>
      <textarea rows={4} style={{ width: "100%" }} value={body} onChange={(e) => setBody(e.target.value)} />
      <button className="primary" disabled={!dirty} onClick={() => send({ type: "rules/set", screen, title, body })}>
        保存
      </button>
      <button disabled={!dirty} onClick={() => (setTitle(rule.title), setBody(rule.body))}>
        編集を取り消す
      </button>
      <button disabled={!rule.edited} onClick={() => confirm(`「${label}」のルールを初期値に戻しますか？`) && send({ type: "rules/reset", screen })}>
        初期値に戻す
      </button>
    </div>
  );
}

function UsersSection({ view, send }: { view: AdminView; send: Send }) {
  const [bulk, setBulk] = useState("");
  const [order, setOrder] = useState<StatusOrder>("registered");
  const create = () => {
    // 1行に「ID,名前」。名前を省略するとIDを名前にする
    const users = bulk
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [id = "", name = ""] = line.split(",").map((s) => s.trim());
        return { id, name };
      });
    if (users.length) send({ type: "user/create", users });
    setBulk("");
  };
  const active = view.users.filter((u) => u.status === "active").length;
  const stats = [
    { label: "登録", value: view.users.length },
    { label: "有効", value: active },
    { label: "敗退", value: view.users.length - active },
    { label: "オンライン", value: view.users.filter((u) => u.online).length },
  ];
  return (
    <Section title="ユーザー">
      <div className="stats">
        {stats.map((st) => (
          <div key={st.label} className="stat">
            <div className="stat-label">{st.label}</div>
            <div className="stat-value">{st.value}</div>
          </div>
        ))}
      </div>
      <textarea rows={3} cols={40} placeholder={"1行に1人「ID,名前」（ID・名前とも重複不可）\nuser01,山田\nuser02,佐藤"} value={bulk} onChange={(e) => setBulk(e.target.value)} />
      <button className="primary" onClick={create}>まとめて作成</button>
      <table>
        <thead>
          <tr>
            <th>名前</th>
            <th>ID</th>
            <th>
              <button className="th-sort" title="クリックで並び順を切り替え（登録順 → 有効が先 → 敗退が先）" onClick={() => setOrder(NEXT_STATUS_ORDER[order])}>
                状態 <span className={order === "registered" ? "muted" : ""}>{order === "registered" ? "⇅" : order === "activeFirst" ? "▲" : "▼"}</span>
              </button>
              {order !== "registered" && <span className="th-sort-note">{STATUS_ORDER_LABELS[order]}</span>}
            </th>
            <th>接続</th>
            <th>有効メダル</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sortByStatus(view.users, order).map((u) => (
            <tr key={u.id} className={u.status === "active" ? "" : "eliminated"}>
              <td>
                <b>{u.name}</b>
              </td>
              <td className="muted">{u.id}</td>
              <td>
                {u.status === "active" ? <span className="tag">有効</span> : <span className="tag eliminated">敗退（{u.eliminatedIn}）</span>}
              </td>
              <td>{u.online ? "●" : <span className="muted">-</span>}</td>
              <td>{u.validMedalCount}</td>
              <td>
                <button onClick={() => send({ type: "user/setStatus", userId: u.id, status: u.status === "active" ? "eliminated" : "active" })}>
                  {u.status === "active" ? "敗退にする" : "復活させる"}
                </button>
                <button onClick={() => confirm(`${u.name} を削除しますか？`) && send({ type: "user/delete", userId: u.id })}>削除</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function UserSelect({ users, value, onChange }: { users: AdminUserRow[]; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">選択</option>
      {users.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
          {u.status === "active" ? "" : "（敗退）"}
        </option>
      ))}
    </select>
  );
}

function MedalsSection({ view, send }: { view: AdminView; send: Send }) {
  const [activeFirst, setActiveFirst] = useState(false);
  // 一覧の行・列とプルダウンの並び。「有効なユーザーを先に」で、今有効な人を前（左・上）にまとめる
  const users = sortByStatus(view.users, activeFirst ? "activeFirst" : "registered");
  const [initial, setInitial] = useState(String(view.medals.initialCount));
  const [t, setT] = useState({ from: "", to: "", owner: "", count: "1" });
  const [x, setX] = useState({ a: "", b: "", aOwner: "", aCount: "1", bOwner: "", bCount: "1" });
  return (
    <Section title="メダル">
      <div className={`announce ${view.medals.published ? "is-done" : ""}`}>
        <span className="announce-state">
          ランキング：{view.medals.published ? `公開中（${new Date(view.medals.published.at).toLocaleTimeString()} 時点・${view.medals.published.entries.length} 人）` : "非公開"}
        </span>
        <button
          className="primary announce-btn"
          onClick={() => confirm("今のメダルランキングを、中継画面と観戦モードに公開しますか？\n（公開した時点の順位を出します。その後の移動は、次に公開するまで出ません）") && send({ type: "medal/publishRanking" })}
        >
          {view.medals.published ? "最新の順位で公開し直す" : "ランキングを公開"}
        </button>
        <button disabled={!view.medals.published} onClick={() => confirm("公開中のランキングを非公開にしますか？") && send({ type: "medal/unpublishRanking" })}>
          非公開にする
        </button>
        <span className="announce-note">本人の保有メダルは、参加者の画面に常に最新の状態で表示されます。他の人の順位は、公開したときだけ中継画面に出ます。</span>
      </div>
      <div>
        初期枚数 <input type="number" value={initial} onChange={(e) => setInitial(e.target.value)} style={{ width: 80 }} />
        <button onClick={() => send({ type: "medal/setInitialCount", count: Number(initial) })}>設定</button>
        <button onClick={() => confirm("全員のメダルを初期状態に戻しますか？") && send({ type: "medal/resetAll" })}>全員を初期状態に戻す</button>
      </div>
      <div>
        移動：
        <UserSelect users={users} value={t.from} onChange={(from) => setT({ ...t, from })} />→
        <UserSelect users={users} value={t.to} onChange={(to) => setT({ ...t, to })} />
        メダルの種類 <UserSelect users={users} value={t.owner} onChange={(owner) => setT({ ...t, owner })} />
        <input type="number" value={t.count} onChange={(e) => setT({ ...t, count: e.target.value })} style={{ width: 70 }} />枚
        <button onClick={() => send({ type: "medal/transfer", from: t.from, to: t.to, owner: t.owner, count: Number(t.count) })}>移動</button>
      </div>
      <div>
        交換：
        <UserSelect users={users} value={x.a} onChange={(a) => setX({ ...x, a })} />が
        <UserSelect users={users} value={x.aOwner} onChange={(aOwner) => setX({ ...x, aOwner })} />
        <input type="number" value={x.aCount} onChange={(e) => setX({ ...x, aCount: e.target.value })} style={{ width: 60 }} />枚 ⇔
        <UserSelect users={users} value={x.b} onChange={(b) => setX({ ...x, b })} />が
        <UserSelect users={users} value={x.bOwner} onChange={(bOwner) => setX({ ...x, bOwner })} />
        <input type="number" value={x.bCount} onChange={(e) => setX({ ...x, bCount: e.target.value })} style={{ width: 60 }} />枚
        <button
          onClick={() =>
            send({
              type: "medal/exchange",
              a: x.a,
              b: x.b,
              aGives: { owner: x.aOwner, count: Number(x.aCount) },
              bGives: { owner: x.bOwner, count: Number(x.bCount) },
            })
          }
        >
          交換
        </button>
      </div>
      <details open>
        <summary>保有状況の一覧（行：持っている人 / 列：メダルの種類。セルをクリックで直接編集。赤い行・灰色の列は敗退者）</summary>
        <div>
          並び順：
          <span className="segmented">
            <button className={activeFirst ? "" : "active"} onClick={() => setActiveFirst(false)}>
              登録順
            </button>
            <button className={activeFirst ? "active" : ""} onClick={() => setActiveFirst(true)}>
              有効なユーザーを先に
            </button>
          </span>
        </div>
        <div className="matrix">
          <table>
            <thead>
              <tr>
                <th>持っている人＼メダル</th>
                {users.map((u) => (
                  <th key={u.id} className={u.status === "active" ? "" : "invalid-col"}>
                    {u.name}
                  </th>
                ))}
                <th>有効合計</th>
              </tr>
            </thead>
            <tbody>
              {users.map((holder) => (
                <tr key={holder.id} className={holder.status === "active" ? "" : "eliminated"}>
                  <th>{holder.name}</th>
                  {users.map((owner) => {
                    const count = view.medals.holdings[holder.id]?.[owner.id] ?? 0;
                    const cls = [holder.id === owner.id ? "self" : "", count === 0 ? "zero" : "", owner.status === "active" ? "" : "invalid-col"].join(" ");
                    return (
                      <td
                        key={owner.id}
                        className={cls}
                        style={{ cursor: "pointer" }}
                        title={`${holder.name} が持つ ${owner.name} のメダル`}
                        onClick={() => {
                          const v = prompt(`${holder.name} が持つ ${owner.name} のメダルの枚数`, String(count));
                          if (v !== null) send({ type: "medal/set", holder: holder.id, owner: owner.id, count: Number(v) });
                        }}
                      >
                        {count}
                      </td>
                    );
                  })}
                  <td>
                    <b>{holder.validMedalCount}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Section>
  );
}

function Game2Section({ view, send }: { view: AdminView; send: Send }) {
  const g = view.game2;
  const b = g.battles;
  const R = g.rules;
  const [amount, setAmount] = useState({ group: "0", kind: "cash", value: "" });
  const [smuggle, setSmuggle] = useState({ group: "0", amount: "" });
  const [rules, setRules] = useState({
    initialCash: formatYen(R.initialCash),
    maxSmuggle: formatYen(R.maxSmuggle),
    penaltyRate: String(R.penaltyRate),
    penaltyTo: R.penaltyTo,
  });
  // 次に密輸する側の目安：回数の少ない側（同じなら A から交互）
  const nextAttacker: Game2GroupNo = b.counts[0] <= b.counts[1] ? 0 : 1;
  const emptyBattle = { attacker: "", smuggler: "", inspector: "", trunk: "", decision: "pass" as "pass" | "doubt", declared: "" };
  const [battle, setBattle] = useState(emptyBattle);
  const attacker = (battle.attacker === "" ? nextAttacker : Number(battle.attacker)) as Game2GroupNo;
  const inspectorSide = (1 - attacker) as Game2GroupNo;
  const assigned = new Set(g.groups.flatMap((gr) => gr.members.map((m) => m.id)));
  const yen = (text: string, label: string): number | null => {
    const n = text.trim() === "" ? 0 : parseYen(text);
    if (n === null) alert(`${label}を読み取れませんでした。「8億5000万」や「100億」のように入力してください`);
    return n;
  };
  const record = () => {
    const trunk = yen(battle.trunk, "トランクの金額");
    if (trunk === null) return;
    const declared = battle.decision === "doubt" ? yen(battle.declared, "ダウトの宣言額") : 0;
    if (declared === null) return;
    const att = g.groups[attacker]?.name;
    const ins = g.groups[inspectorSide]?.name;
    const j = judgeBattle(trunk, battle.decision, declared, R.penaltyRate);
    const to = R.penaltyTo === "smuggled" ? "密輸額" : "所持金";
    const lines = [
      `第${b.total + 1}戦：${att}の密輸（トランク ${formatYen(trunk)}）に、${ins}が${battle.decision === "pass" ? "パス" : `ダウト（宣言 ${formatYen(declared)}）`}`,
      "",
      j.result === "smuggled"
        ? `→ 密輸成功：${ins}の所持金から ${formatYen(j.amount)} が${att}の密輸額へ`
        : j.result === "caught"
          ? `→ 検査成功：${att}の所持金から ${formatYen(j.amount)} が${ins}の所持金へ`
          : j.result === "falseDoubt"
            ? "→ 空のトランクにダウト（検査失敗）"
            : "→ 空のトランクでパス（お金の動きなし）",
      ...(j.penalty > 0 ? [`→ ダウトが外れたので、${ins}の所持金から ${formatYen(j.penalty)}（宣言額の ${R.penaltyRate}％）が${att}の${to}へ`] : []),
    ];
    if (!confirm(`${lines.join("\n")}\n\n記録しますか？`)) return;
    send({
      type: "game2/recordBattle",
      battle: { attacker, smuggler: battle.smuggler || null, inspector: battle.inspector || null, trunk, decision: battle.decision, declared },
    });
    setBattle(emptyBattle);
  };
  const even = b.counts[0] === b.counts[1];
  const [g2Turns, setG2Turns] = useState(String(b.totalTurns || 12));
  // 各チームがターン数ぶん密輸し終えたか
  const turnsDone = b.totalTurns > 0 && b.counts[0] >= b.totalTurns && b.counts[1] >= b.totalTurns;
  const resultText = (r: (typeof b.recent)[number]) => {
    const att = g.groups[r.attacker]?.name;
    const ins = g.groups[1 - r.attacker]?.name;
    const who = (n?: string | null) => (n ? `（${n}）` : "");
    const pen = r.penalty > 0 ? `・ダウトが外れて ${formatYen(r.penalty)} 支払い` : "";
    switch (r.result) {
      case "smuggled":
        return `${att}${who(r.smugglerName)}の密輸成功 ${formatYen(r.amount)}${pen}`;
      case "caught":
        return `${ins}${who(r.inspectorName)}の検査成功（${formatYen(r.amount)} 没収）`;
      case "falseDoubt":
        return `空のトランクにダウト。${ins}${who(r.inspectorName)}が ${formatYen(r.penalty)} 支払い`;
      default:
        return `${att}${who(r.smugglerName)}は空のトランクでパス`;
    }
  };
  const noRole = g.people.filter((p) => p.smuggleCount + p.inspectCount === 0);
  return (
    <Section title={`密輸ゲーム（ターン${b.turn}${b.totalTurns ? ` / ${b.totalTurns}` : ""}・${phaseLabel(g.phase)}）`}>
      <div>
        ターン数（開始前に決める。1ターン＝両チームが1回ずつ密輸）：<input type="number" min={1} value={g2Turns} onChange={(e) => setG2Turns(e.target.value)} style={{ width: 60 }} />
        <button onClick={() => send({ type: "game2/setTotalTurns", count: Number(g2Turns) })}>設定</button>
        <span className={b.totalTurns > 0 ? "" : "invalid-text"}>
          （現在：{b.totalTurns > 0 ? `${b.totalTurns} ターン＝各チーム ${b.totalTurns} 回・合計 ${b.totalTurns * 2} 戦` : "未設定。設定しないと始められません"}）
        </span>
      </div>
      <div>
        <button onClick={() => send({ type: "game2/autoAssign" })}>有効なユーザーを自動で振り分け</button>
      </div>
      {/* 密輸ゲームには開始・終了のコマンドがないため、フェーズの切り替えが通常の進行操作になる */}
      <div>
        進行：
        <PhaseSwitch phases={["setup", "playing", "finished"] as const} current={g.phase} onChange={(p) => send({ type: "game2/setPhase", phase: p })} />
      </div>
      <details>
        <summary>
          ルール（初期資金 {formatYen(R.initialCash)}・トランクの上限 {formatYen(R.maxSmuggle)}・ダウトが外れたら宣言額の {R.penaltyRate}％を
          {R.penaltyTo === "smuggled" ? "密輸額" : "所持金"}へ）
        </summary>
        <div>
          初期資金 <input value={rules.initialCash} onChange={(e) => setRules({ ...rules, initialCash: e.target.value })} style={{ width: 120 }} />
          ｜トランクの上限 <input value={rules.maxSmuggle} onChange={(e) => setRules({ ...rules, maxSmuggle: e.target.value })} style={{ width: 120 }} />
        </div>
        <div>
          ダウトが外れたとき（宣言額 ＜ 中身・空のトランク）、検査した側が宣言額の
          <input type="number" min={0} max={100} value={rules.penaltyRate} onChange={(e) => setRules({ ...rules, penaltyRate: e.target.value })} style={{ width: 60 }} />％ を払う（原作は 50％・0 で払わない）。入れ先：
          <select value={rules.penaltyTo} onChange={(e) => setRules({ ...rules, penaltyTo: e.target.value as "smuggled" | "cash" })}>
            <option value="smuggled">密輸した側の密輸額</option>
            <option value="cash">密輸した側の所持金</option>
          </select>
        </div>
        <button
          onClick={() => {
            const initialCash = yen(rules.initialCash, "初期資金");
            const maxSmuggle = initialCash === null ? null : yen(rules.maxSmuggle, "トランクの上限");
            if (initialCash !== null && maxSmuggle !== null) {
              send({
                type: "game2/setRules",
                rules: { initialCash, maxSmuggle, penaltyRate: Number(rules.penaltyRate), penaltyTo: rules.penaltyTo },
              });
            }
          }}
        >
          ルールを設定
        </button>
        <button onClick={() => confirm(`両グループの所持金を ${formatYen(R.initialCash)} にし、密輸額と対戦の記録を消します。よろしいですか？`) && send({ type: "game2/resetCash" })}>
          所持金を初期資金にする（対戦の記録も消去）
        </button>
      </details>
      <div className="subcard">
        <b>
          対戦の記録：第{b.total + 1}戦（{g.groups[attacker]?.name ?? ""}の {b.counts[attacker] + 1} 回目{b.totalTurns > 0 && ` / ${b.totalTurns} 回`}）
        </b>
        <span className={even ? "muted" : "invalid-text"}>
          {" "}
          A {b.counts[0]} 回・B {b.counts[1]} 回{even ? "（そろっています）" : "（回数がそろっていません）"}
          {turnsDone && "。設定したターン数をすべて終えました。続ける場合はターン数を増やしてください"}
        </span>
        <div>
          密輸する側：
          <select value={String(attacker)} onChange={(e) => setBattle({ ...battle, attacker: e.target.value, smuggler: "", inspector: "" })}>
            <option value="0">{g.groups[0]?.name}</option>
            <option value="1">{g.groups[1]?.name}</option>
          </select>
          ｜密輸役
          <select value={battle.smuggler} onChange={(e) => setBattle({ ...battle, smuggler: e.target.value })}>
            <option value="">（未選択）</option>
            {g.groups[attacker]?.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          ｜検査役
          <select value={battle.inspector} onChange={(e) => setBattle({ ...battle, inspector: e.target.value })}>
            <option value="">（未選択）</option>
            {g.groups[inspectorSide]?.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          トランクの中身 <input value={battle.trunk} placeholder="例：8億5000万（空なら0）" onChange={(e) => setBattle({ ...battle, trunk: e.target.value })} style={{ width: 160 }} />
          ｜検査役の判断：
          <label>
            <input type="radio" name="g2-decision" checked={battle.decision === "pass"} onChange={() => setBattle({ ...battle, decision: "pass" })} />
            パス
          </label>
          <label>
            <input type="radio" name="g2-decision" checked={battle.decision === "doubt"} onChange={() => setBattle({ ...battle, decision: "doubt" })} />
            ダウト
          </label>
          {battle.decision === "doubt" && (
            <>
              宣言額 <input value={battle.declared} placeholder="例：5億" onChange={(e) => setBattle({ ...battle, declared: e.target.value })} style={{ width: 120 }} />
            </>
          )}
          <button className="primary" onClick={record}>
            結果を確認して記録
          </button>
        </div>
        <p className="muted">結果とお金の動きは原作ルールで自動計算します（記録の前に内容を確認できます）。間違えたときは「取り消す」で戻せます。</p>
        {b.recent.length > 0 && (
          <details>
            <summary>これまでの対戦（{b.total} 戦）</summary>
            <ol reversed>
              {b.recent.map((r) => (
                <li key={r.no}>
                  第{r.no}戦（ターン{r.turn}）：{resultText(r)}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <div className="grid2">
        {g.groups.map((gr) => (
          <div key={gr.no} className="subcard">
            <b>{gr.name}</b>
            {g.winner === gr.no && " 🏆"} 所持金 {formatYen(gr.cash)} / 密輸額 {formatYen(gr.smuggled)}（合計 {formatYen(gr.cash + gr.smuggled)}）
            <div className="muted">密輸した回数：{b.counts[gr.no]} 回</div>
            <div>
              {gr.members.map((m) => (
                <button key={m.id} className={elimClass(view, m.id)} title="クリックで相手グループへ" onClick={() => send({ type: "game2/assign", userId: m.id, group: (1 - gr.no) as Game2GroupNo })}>
                  {m.name}
                </button>
              ))}
            </div>
            <button
              disabled={!even}
              title={even ? "" : "両チームの対戦回数がそろっていません"}
              onClick={() => confirm(`${gr.name}の勝利を確定しますか？（相手グループは敗退）`) && send({ type: "game2/settle", winner: gr.no })}
            >
              このグループの勝利を確定
            </button>
          </div>
        ))}
      </div>
      <details>
        <summary>
          個人の記録（{g.people.length} 人中 {g.people.length - noRole.length} 人が役割を担当済み）
        </summary>
        {noRole.length > 0 && <p className="invalid-text">まだ役割を担当していない人：{noRole.map((p) => p.name).join("、")}</p>}
        <table>
          <thead>
            <tr>
              <th>名前</th>
              <th>グループ</th>
              <th>密輸役（成功/担当）</th>
              <th>密輸した金額</th>
              <th>没収された金額</th>
              <th>検査役（成功/担当）</th>
              <th>没収した金額</th>
              <th>ダウトで払った金額</th>
            </tr>
          </thead>
          <tbody>
            {g.people.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.group === null ? "-" : g.groups[p.group]?.name}</td>
                <td>
                  {p.smuggleSuccess}/{p.smuggleCount}
                </td>
                <td>{formatYen(p.smuggledAmount)}</td>
                <td>{formatYen(p.lostAmount)}</td>
                <td>
                  {p.inspectSuccess}/{p.inspectCount}
                </td>
                <td>{formatYen(p.gainedAmount)}</td>
                <td>{formatYen(p.penaltyPaid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details>
        <summary>金額の直接操作（間違いの修正用）</summary>
        <div>
          金額：
          <select value={amount.group} onChange={(e) => setAmount({ ...amount, group: e.target.value })}>
            <option value="0">Aグループ</option>
            <option value="1">Bグループ</option>
          </select>
          <select value={amount.kind} onChange={(e) => setAmount({ ...amount, kind: e.target.value })}>
            <option value="cash">所持金</option>
            <option value="smuggled">密輸額</option>
          </select>
          <input value={amount.value} placeholder="例：100億" onChange={(e) => setAmount({ ...amount, value: e.target.value })} style={{ width: 120 }} />
          <button
            onClick={() => {
              const n = yen(amount.value, "金額");
              if (n !== null) send({ type: "game2/setAmount", group: Number(amount.group) as Game2GroupNo, kind: amount.kind as Game2AmountKind, amount: n });
            }}
          >
            この値にする
          </button>
          <button
            onClick={() => {
              const n = yen(amount.value, "金額");
              if (n !== null) send({ type: "game2/addAmount", group: Number(amount.group) as Game2GroupNo, kind: amount.kind as Game2AmountKind, delta: n });
            }}
          >
            この値を足す
          </button>
        </div>
        <div>
          密輸成功（対戦の記録に残らない）：
          <select value={smuggle.group} onChange={(e) => setSmuggle({ ...smuggle, group: e.target.value })}>
            <option value="0">Aグループ</option>
            <option value="1">Bグループ</option>
          </select>
          が
          <input value={smuggle.amount} placeholder="例：5億" onChange={(e) => setSmuggle({ ...smuggle, amount: e.target.value })} style={{ width: 120 }} />
          <button
            onClick={() => {
              const n = yen(smuggle.amount, "金額");
              if (n !== null) send({ type: "game2/smuggle", group: Number(smuggle.group) as Game2GroupNo, amount: n });
            }}
          >
            密輸成功（相手の所持金 → 自分の密輸額）
          </button>
        </div>
      </details>
      <p className="muted">
        未所属：
        {view.users
          .filter((u) => !assigned.has(u.id))
          .map((u) => (
            <button key={u.id} className={elimClass(view, u.id)} onClick={() => send({ type: "game2/assign", userId: u.id, group: 0 })}>
              {u.name}
            </button>
          ))}
      </p>
    </Section>
  );
}

function Game1Section({ view, send }: { view: AdminView; send: Send }) {
  const g = view.game1;
  const [ballots, setBallots] = useState(String(GAME1_DEFAULT_BALLOTS));
  // 勝者の候補（各部屋の累計得票の多い順に、勝者の人数分）。サーバーが求める。
  // 境目が同票で決まらない部屋は、境目より上の人だけが入る（残りは管理者が表から選ぶ）
  const suggested = g.rooms.flatMap((r) => r.suggestedWinners);
  // 選択は、手で変えるまでは自動（確定済みなら勝者、まだなら勝者の候補）。
  // 得票が変わると自動の選択も追いかける。チェックを手で変えると、その時点の選択から手動になる
  const [manual, setManual] = useState<Set<string> | null>(null);
  const autoSelected = new Set(g.winners.length > 0 ? g.winners : suggested);
  const selected = manual ?? autoSelected;
  const setSelected = setManual;
  const [move, setMove] = useState({ from: "", to: "", count: "1" });
  const [ballotMove, setBallotMove] = useState({ from: "", to: "", count: "1" });
  // 表の行から開く「累計得票の譲渡」（開いている人の ID と、譲渡先・票数）
  const [rowMove, setRowMove] = useState<{ from: string; to: string; count: string } | null>(null);
  // 譲渡先の候補（部屋に入っている全員。部屋の名前つき）
  const transferTargets = g.rooms.flatMap((r) => r.members.map((m) => ({ id: m.id, label: `${r.name}：${m.name}（累計 ${m.total}票）` })));
  const [winnersPerRoom, setWinnersPerRoom] = useState(String(g.winnersPerRoom || 15));
  const [g1Turns, setG1Turns] = useState(String(g.totalTurns || 2));
  const assigned = new Set(g.rooms.flatMap((r) => r.members.map((m) => m.id)));
  // 勝者の確定ボタンは、人のいる全部屋で選択人数が設定どおりのときだけ押せる（最終判定はサーバー）
  const pickedPerRoom = g.rooms.map((r) => r.members.filter((m) => selected.has(m.id)).length);
  const canSettle = g.winnersPerRoom > 0 && g.rooms.every((r, i) => r.members.length === 0 || pickedPerRoom[i] === g.winnersPerRoom);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const nameOf = (id: string) => view.users.find((u) => u.id === id)?.name ?? id;
  // 同票の警告は、得票が確定した後（結果発表・勝者確定）だけ出す
  const showTies = g.phase === "result" || g.phase === "finished";
  const tiedRooms = showTies ? g.rooms.filter((r) => r.tiedAtBoundary.length > 0) : [];
  const differsFromSuggestion = tiedRooms.length === 0 && (suggested.length !== selected.size || suggested.some((id) => !selected.has(id)));
  return (
    <Section title={`英雄ゲーム（ターン${g.turn}${g.totalTurns ? ` / ${g.totalTurns}` : ""}・${phaseLabel(g.phase)}）`}>
      <div>
        投票権の使い切り：
        <label>
          <input type="radio" name="g1-require-all" checked={g.requireAllBallots} onChange={() => send({ type: "game1/setRequireAllBallots", required: true })} />
          使わなかった票は、締切時に同じ部屋の人へ自動で均等に配る
        </label>
        <label>
          <input type="radio" name="g1-require-all" checked={!g.requireAllBallots} onChange={() => send({ type: "game1/setRequireAllBallots", required: false })} />
          使わなかった票は消える
        </label>
        <span className="muted">（参加者は送った票を変更できず、残りの票だけを追加で投票できます。投票先は本人の画面にも出ません）</span>
      </div>
      <div>
        <button onClick={() => confirm("全ユーザーを3部屋に振り分け直しますか？") && send({ type: "game1/autoAssign" })}>全ユーザーを自動で振り分け</button>
        <button onClick={() => send({ type: "game1/startTurn" })}>次のターンの投票を開始</button>
        <button onClick={() => send({ type: "game1/close" })}>投票を締め切る</button>
      </div>
      <div>
        <b>投票権の譲渡</b>（毎ターン配る票）：
        <UserSelect users={view.users.filter((u) => assigned.has(u.id))} value={ballotMove.from} onChange={(from) => setBallotMove({ ...ballotMove, from })} />の投票権から
        <input type="number" min={1} value={ballotMove.count} onChange={(e) => setBallotMove({ ...ballotMove, count: e.target.value })} style={{ width: 60 }} />票を
        <UserSelect users={view.users.filter((u) => assigned.has(u.id))} value={ballotMove.to} onChange={(to) => setBallotMove({ ...ballotMove, to })} />へ
        <button onClick={() => send({ type: "game1/transferBallots", from: ballotMove.from, to: ballotMove.to, count: Number(ballotMove.count) })}>譲渡</button>
        <div className="muted">
          次に投票できる票数を人から人へ渡します（例：15票の人が5票渡すと、10票と20票になります）。譲渡した票数は次のターン以降も続きます。
          投票中は、まだ使っていない票だけ譲渡できます。今の票数は、下の表の「票」（使った票 / 配った票）で確認できます。
        </div>
      </div>
      <div>
        <b>累計得票の譲渡</b>（これまでに集まった得票）：
        <UserSelect users={view.users.filter((u) => assigned.has(u.id))} value={move.from} onChange={(from) => setMove({ ...move, from })} />の累計得票から
        <input type="number" min={1} value={move.count} onChange={(e) => setMove({ ...move, count: e.target.value })} style={{ width: 60 }} />票を
        <UserSelect users={view.users.filter((u) => assigned.has(u.id))} value={move.to} onChange={(to) => setMove({ ...move, to })} />へ
        <button onClick={() => send({ type: "game1/transferVotes", from: move.from, to: move.to, count: Number(move.count) })}>譲渡</button>
        <div className="muted">部屋が違う人へも譲渡できます（それぞれの部屋の順位に反映されます）。勝者の確定前だけ。下の表の各行の「譲渡」からも操作できます。</div>
      </div>
      <details>
        <summary>投票権の一括設定（基本は全員 {GAME1_DEFAULT_BALLOTS} 票。部屋にいる全員を同じ票数にそろえる。間違いの修正用）</summary>
        票数 <input type="number" value={ballots} onChange={(e) => setBallots(e.target.value)} style={{ width: 70 }} />
        <button onClick={() => send({ type: "game1/setBallots", userIds: [...assigned], count: Number(ballots) })}>部屋にいる全員に設定</button>
      </details>
      <div>
        勝者の人数：各部屋 <input type="number" value={winnersPerRoom} onChange={(e) => setWinnersPerRoom(e.target.value)} style={{ width: 60 }} />人
        <button onClick={() => send({ type: "game1/setWinnersPerRoom", count: Number(winnersPerRoom) })}>設定</button>
        <span className={g.winnersPerRoom > 0 ? "" : "muted"}>（現在：{g.winnersPerRoom > 0 ? `各部屋 ${g.winnersPerRoom} 人` : "未設定"}）</span>
      </div>
      <div>
        ターン数（開始前に決める）：<input type="number" min={1} value={g1Turns} onChange={(e) => setG1Turns(e.target.value)} style={{ width: 60 }} />
        <button onClick={() => send({ type: "game1/setTotalTurns", count: Number(g1Turns) })}>設定</button>
        <span className={g.totalTurns > 0 ? "" : "invalid-text"}>（現在：{g.totalTurns > 0 ? `${g.totalTurns} ターン` : "未設定。設定しないと投票を始められません"}）</span>
      </div>
      <div className="grid3">
        {g.rooms.map((room) => (
          <div key={room.no} className="subcard">
            <div className="room-head">
              <b>{room.name}</b>（{room.members.length}人・累計得票の多い順）
              <span className={g.winnersPerRoom > 0 && room.members.length > 0 && pickedPerRoom[room.no] !== g.winnersPerRoom ? "invalid-text" : "muted"}>
                勝者に選択：{pickedPerRoom[room.no]} / {g.winnersPerRoom || "-"} 人
              </span>
            </div>
            {showTies && room.tiedAtBoundary.length > 0 && (
              <p className="invalid-text">
                同票で勝ち残りの境界が決まりません：{room.tiedAtBoundary.map(nameOf).join("・")}（{room.members.find((m) => m.id === room.tiedAtBoundary[0])?.total}票）から {room.tiedSeats} 人を選んでください
              </p>
            )}
            <table>
              <thead>
                <tr>
                  <th></th>
                  <th>順位</th>
                  <th>名前</th>
                  <th title="使った票 / 配った票">票</th>
                  <th title="今のターンの得票（途中経過）">今</th>
                  <th>累計</th>
                  <th>部屋</th>
                  <th title="この人の累計得票を別の人へ譲渡する">累計の譲渡</th>
                </tr>
              </thead>
              <tbody>
                {room.members.map((m) => (
                  <Fragment key={m.id}>
                  <tr className={elimClass(view, m.id)}>
                    <td>
                      <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                    </td>
                    <td>{m.rank}</td>
                    <td className="name" title={`投票内容：${JSON.stringify(m.votes)}`}>
                      {m.name}
                      {m.winner && " 🏆"}
                      {!m.voted && <span className="mini-tag">未投票</span>}
                    </td>
                    <td title="使った票 / 配った票">{m.used}/{m.ballots}</td>
                    <td>{m.currentReceived}</td>
                    <td
                      style={{ cursor: "pointer" }}
                      title={`調整 ${m.adjustment}。クリックで直接編集`}
                      onClick={() => {
                        const v = prompt(`${m.name} の累計得票`, String(m.total));
                        if (v !== null) send({ type: "game1/setTotal", userId: m.id, total: Number(v) });
                      }}
                    >
                      {m.total}
                    </td>
                    <td>
                      <select value={room.no} onChange={(e) => send({ type: "game1/assign", userId: m.id, room: e.target.value === "" ? null : (Number(e.target.value) as Game1RoomNo) })}>
                        <option value="0">1</option>
                        <option value="1">2</option>
                        <option value="2">3</option>
                        <option value="">外す</option>
                      </select>
                    </td>
                    <td>
                      <button
                        disabled={m.total <= 0 || g.phase === "finished"}
                        title={g.phase === "finished" ? "勝者の確定後は譲渡できません" : m.total <= 0 ? "累計得票がありません" : `${m.name} の累計得票を別の人へ譲渡します`}
                        onClick={() => setRowMove(rowMove?.from === m.id ? null : { from: m.id, to: "", count: "1" })}
                      >
                        {rowMove?.from === m.id ? "閉じる" : "譲渡"}
                      </button>
                    </td>
                  </tr>
                  {rowMove?.from === m.id && (
                    <tr className="row-transfer">
                      <td colSpan={8}>
                        {m.name} の累計得票（{m.total}票）から
                        <input type="number" min={1} max={m.total} value={rowMove.count} onChange={(e) => setRowMove({ ...rowMove, count: e.target.value })} style={{ width: 60 }} />票を
                        <select value={rowMove.to} onChange={(e) => setRowMove({ ...rowMove, to: e.target.value })}>
                          <option value="">譲渡先を選択</option>
                          {transferTargets.filter((t) => t.id !== m.id).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        へ
                        <button
                          className="primary"
                          disabled={!rowMove.to}
                          onClick={() => {
                            send({ type: "game1/transferVotes", from: m.id, to: rowMove.to, count: Number(rowMove.count) });
                            setRowMove(null);
                          }}
                        >
                          譲渡
                        </button>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <div>
        <button
          className="primary"
          disabled={!canSettle || g.announced}
          title={g.announced ? "発表済みです。変更する場合は、下の「フェーズを直接変更」で戻してから確定し直してください" : canSettle ? "" : "勝者の人数を設定し、各部屋でちょうどその人数を選んでください"}
          onClick={() =>
            confirm(
              `選択した ${selected.size} 人を勝者に確定しますか？\n` +
                "（まだ発表しません。参加者・投影用画面には「まもなく発表します」と表示され、発表するまでは何度でも確定し直せます。部屋にいるそれ以外の人は、発表したときに敗退になります）" +
                (differsFromSuggestion ? "\n※ 得票上位の候補と異なる人が選ばれています" : ""),
            ) && (send({ type: "game1/settle", winners: [...selected] }), setManual(null))
          }
        >
          {g.winners.length > 0 && !g.announced ? "選択した人で確定し直す" : "選択した人を勝者に確定"}
        </button>
        <button disabled={manual === null} title="手で変えたチェックを、自動の選択（各部屋で累計得票の多い順の候補）に戻します" onClick={() => setManual(null)}>
          自動の選択に戻す
        </button>
        <button onClick={() => setSelected(new Set())}>選択を解除</button>
        <span className="muted">
          {manual === null
            ? g.winners.length > 0
              ? "チェック：確定した勝者"
              : "チェック：自動（各部屋で累計得票の多い順に、勝者の人数分）"
            : "チェック：手動で変更中"}
        </span>
        {tiedRooms.length > 0 && manual === null && g.winners.length === 0 && (
          <span className="invalid-text">同票の部屋は、境界より上の人だけを自動で選んでいます。残りは表から選んでください</span>
        )}
      </div>
      <AnnouncePanel
        settled={g.phase === "finished" && g.winners.length > 0}
        announced={g.announced}
        winners={g.winners.map(nameOf)}
        onAnnounce={() => send({ type: "game1/announce" })}
        onCancel={() => send({ type: "game1/cancelAnnounce" })}
        cancelConfirm={
          "英雄ゲームの勝者の発表を取り消しますか？\n" +
          "・参加者・投影用画面は「まもなく発表します」に戻ります\n" +
          "・この発表で敗退になった人を有効に戻します（メダルも有効に戻ります）。他のゲームなどで敗退していた人はそのままです\n" +
          "・勝者は「確定済み・未発表」に戻り、確定し直してから発表できます"
        }
        cancelBlockedReason={g.cancelBlockedReason}
        note={
          g.announced
            ? "参加者・投影用画面に勝者を表示しています。部屋にいたそれ以外の人は敗退になりました。勝者を変更するときは「発表を取り消す」を押してください（次のゲームへ進んだ後は取り消せません）。"
            : "勝者を確定しても、発表するまでは参加者・投影用画面に勝者を送りません（「まもなく発表します」と表示）。発表すると全員の画面に一斉に表示され、部屋にいるそれ以外の人が敗退になります。"
        }
      />
      <p className="muted">
        未所属：
        {view.users
          .filter((u) => !assigned.has(u.id))
          .map((u) => (
            <button key={u.id} className={elimClass(view, u.id)} onClick={() => send({ type: "game1/assign", userId: u.id, room: 0 })}>
              {u.name}
            </button>
          ))}
      </p>
      <PhaseFixer
        phases={["setup", "voting", "result", "finished"] as const}
        current={g.phase}
        onChange={(p) => send({ type: "game1/setPhase", phase: p })}
        note={
          "ターン番号・投票内容・得票は変わりません（「投票中」に戻すと、同じターンの投票をやり直せます）。" +
          (g.announced ? "勝者の発表中は戻せません。先に「発表を取り消す」を行ってください。" : "")
        }
      />
    </Section>
  );
}

/** 少数決の終了後、勝ち残った人を選んで確定する（選び直して確定し直すこともできる） */
function Game3Survivors({ view, send }: { view: AdminView; send: Send }) {
  const g = view.game3;
  // 初期の選択：確定済みならその人たち、まだなら今有効な人
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(g.survivors.length > 0 ? g.survivors : view.users.filter((u) => u.status === "active").map((u) => u.id)),
  );
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const names = view.users.filter((u) => selected.has(u.id)).map((u) => u.name);
  return (
    <details open={g.phase === "result" || g.phase === "finished"}>
      <summary>
        勝ち残りの確定{g.phase === "finished" && `（確定済み：${g.survivors.length}人）`}
      </summary>
      <p className="muted">選んだ人は有効（敗退していれば復活）、それ以外の有効な人は敗退になります。確定後、プレイヤーと投影用画面に勝ち残りを表示します。</p>
      <div>
        {view.users.map((u) => (
          <label key={u.id} className={u.status === "active" ? "" : "eliminated"} style={{ marginRight: 12, whiteSpace: "nowrap" }}>
            <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
            {u.name}
            {u.status === "active" ? "" : "（敗退）"}
            {g.survivors.includes(u.id) && " 🏆"}
          </label>
        ))}
      </div>
      <button onClick={() => setSelected(new Set(view.users.filter((u) => u.status === "active").map((u) => u.id)))}>今有効な人を選ぶ</button>
      <button onClick={() => setSelected(new Set())}>選択を解除</button>
      <button
        className="primary"
        onClick={() =>
          confirm(
            selected.size === 0
              ? "勝ち残りなし（0人）で少数決を終了しますか？（今有効な人は全員敗退）"
              : `次の ${selected.size} 人を勝ち残りに確定しますか？（それ以外の有効な人は敗退）\n${names.join("、")}`,
          ) &&
          send({ type: "game3/settle", survivors: [...selected] })
        }
      >
        選んだ {selected.size} 人を勝ち残りに確定
      </button>
    </details>
  );
}

function Game3Section({ view, send }: { view: AdminView; send: Send }) {
  const g = view.game3;
  const [question, setQuestion] = useState("");
  const label = (a: "yes" | "no" | null) => (a === "yes" ? "Yes" : a === "no" ? "No" : "-");
  return (
    <Section title={`少数決（ターン${g.turn}・${phaseLabel(g.phase)}）`}>
      <div>
        オーナー：
        <UserSelect users={view.users} value={g.ownerId ?? ""} onChange={(id) => send({ type: "game3/setOwner", userId: id || null })} />
        <span className="muted">（ターン数の制限はありません。勝ち残りの人数を見て、運営が終了を判断します）</span>
      </div>
      <div>
        <button onClick={() => send({ type: "game3/startTurn" })}>次のターンを開始</button>
        <button onClick={() => send({ type: "game3/openVoting" })}>投票を開始</button>
        <button onClick={() => send({ type: "game3/close" })}>締め切る（投票完了）</button>
        <button onClick={() => confirm("結果を発表しますか？（多数派の有効なユーザーは敗退）") && send({ type: "game3/reveal" })}>結果を発表</button>
        <button disabled={!g.canRevote} title="無効になったターンで、同じ質問のまま1回だけ投票をやり直します（ターン数には数えません）" onClick={() => send({ type: "game3/revote" })}>
          再投票を開始
        </button>
        {g.revote && <span className="tag">再投票中</span>}
      </div>
      <p className={g.activeCount <= GAME3_END_THRESHOLD ? "invalid-text" : "muted"}>
        勝ち残り：<b>{g.activeCount}</b> 人
        {g.activeCount <= GAME3_END_THRESHOLD &&
          `　— ${GAME3_END_THRESHOLD}人以下になりました。少数決を終了してください（下の「勝ち残りの確定」）${g.activeCount === 0 ? "。勝ち残りは0人です" : ""}`}
      </p>
      <div>
        質問：<b>{g.question || <span className="muted">（未入力）</span>}</b>
        <br />
        <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="管理者が質問を入力・修正する場合" style={{ width: 360 }} />
        <button onClick={() => send({ type: "game3/setQuestion", text: question })}>質問を設定</button>
      </div>
      <p>
        途中経過（管理者のみ）：Yes <b>{g.yes}</b> / No <b>{g.no}</b>（{g.answers.filter((a) => a.answer).length} / {g.answers.length} 人が投票）
      </p>
      <details>
        <summary>投票内容</summary>
        <table>
          <tbody>
            {g.answers.map((a) => (
              <tr key={a.id} className={a.active ? "" : "eliminated"}>
                <td>{a.name}</td>
                <td>{a.active ? "" : <span className="tag eliminated">敗退</span>}</td>
                <td>{label(a.answer)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <Game3Survivors view={view} send={send} />
      <details>
        <summary>これまでの結果</summary>
        <ol>
          {g.history.map((r, i) => (
            <li key={i}>
              {r.revote && "［再投票］"}「{r.question}」Yes {r.yes} / No {r.no} →{" "}
              {r.majority === null ? `${voidReason(r)}のため無効` : `多数派 ${label(r.majority)}。敗退：${r.eliminatedNames.join("、") || "なし"}`}
            </li>
          ))}
        </ol>
      </details>
      <PhaseFixer
        phases={["setup", "question", "voting", "closed", "result", "finished"] as const}
        current={g.phase}
        onChange={(p) => send({ type: "game3/setPhase", phase: p })}
        note="ターン番号・質問・回答・敗退は変わりません。"
      />
    </Section>
  );
}
