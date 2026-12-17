// 参加者管理：表示名と ID（運営が決める。ログインに使う）で登録・編集する。内部の識別子は画面に出さない
// ID は管理画面にだけ届く（本人以外には見せない）。初期は伏せて表示し、封筒に入れるときだけ表示する
import { useMemo, useState } from "react";
import type { AdminUserRow } from "../../shared/views";
import { ActionButton, ArmButton, ArmCommand, Badge, Card, Field, Fold, useAdmin } from "./ui";

export function PeoplePage() {
  const { view } = useAdmin();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "eliminated" | "left" | "offline" | "noid">("all");
  const [showId, setShowId] = useState(false);
  const [printing, setPrinting] = useState(false);
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return view.users.filter(
      (u) =>
        (!k || u.name.toLowerCase().includes(k)) &&
        (filter === "all" ||
          (filter === "active" && u.status === "active") ||
          (filter === "eliminated" && u.status === "eliminated") ||
          (filter === "left" && u.left) ||
          (filter === "offline" && !u.online) ||
          (filter === "noid" && !u.loginId)),
    );
  }, [view.users, q, filter]);
  const active = view.users.filter((u) => u.status === "active").length;
  const missing = view.users.filter((u) => !u.loginId).length;
  if (printing) return <PrintList onClose={() => setPrinting(false)} />;
  return (
    <div className="page">
      <AddPerson />
      <Card
        title={
          <>
            参加者　<Badge tone="navy">{view.users.length} 人</Badge> <Badge tone="ok">勝ち残り {active}</Badge> <Badge tone="muted">敗退 {view.users.length - active}</Badge>{" "}
            <Badge tone="info">接続中 {view.users.filter((u) => u.online).length}</Badge>
          </>
        }
        actions={
          <span className="row">
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="表示名で検索" aria-label="参加者の検索" />
            <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="絞り込み">
              <option value="all">すべて</option>
              <option value="active">勝ち残り</option>
              <option value="eliminated">敗退</option>
              <option value="left">途中退室</option>
              <option value="offline">未接続</option>
              <option value="noid">ID 未設定</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={showId} onChange={(e) => setShowId(e.target.checked)} />
              ID を表示
            </label>
            <button type="button" className="btn btn-default btn-sm" onClick={() => setPrinting(true)}>
              封筒用の一覧
            </button>
          </span>
        }
      >
        {missing > 0 && (
          <p className="note note-warn">
            ID が未設定の参加者が {missing} 人います（この人たちはログインできません）。各行の「ID」の「設定」から入力してください。
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilter("noid")}>
              未設定の人だけ表示
            </button>
          </p>
        )}
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>表示名</th>
                <th>ID（ログイン用）</th>
                <th>状態</th>
                <th className="num">有効 / 無効メダル</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <PersonRow key={u.id} u={u} showId={showId} />
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="muted">該当する参加者はいません</p>}
      </Card>
    </div>
  );
}

function AddPerson() {
  const { send } = useAdmin();
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  return (
    <Card title="参加者を登録">
      <div className="row">
        <Field label="表示名（学生の名前）">
          <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="例：山田 太郎" />
        </Field>
        <Field label="ID（ログイン用・運営が決める）" hint="英数字4文字以上。他の人に推測されにくいもの">
          <input className="input" value={loginId} maxLength={40} onChange={(e) => setLoginId(e.target.value)} placeholder="例：hgt-7k3m" autoComplete="off" />
        </Field>
        <ActionButton
          variant="primary"
          disabled={!name.trim() || !loginId.trim()}
          run={() => send({ type: "user/create", users: [{ name: name.trim(), loginId: loginId.trim() }] }, { quiet: true })}
          onDone={() => {
            setName("");
            setLoginId("");
          }}
          doneText="登録しました"
        >
          登録する
        </ActionButton>
      </div>
      <p className="muted small">ID は参加者のログインに使います。本人以外には見せないでください（参加者・中継画面には表示されません）。大文字・小文字や記号の違いは同じ ID とみなします。</p>
    </Card>
  );
}

function PersonRow({ u, showId }: { u: AdminUserRow; showId: boolean }) {
  const { send } = useAdmin();
  const [editing, setEditing] = useState<"name" | "id" | null>(null);
  const [name, setName] = useState(u.name);
  const [loginId, setLoginId] = useState(u.loginId ?? "");
  return (
    <tr className={u.status === "eliminated" ? "is-out" : ""}>
      <td>
        {editing === "name" ? (
          <span className="row">
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoFocus aria-label="表示名" />
            <ActionButton size="sm" variant="primary" disabled={!name.trim() || name.trim() === u.name} run={() => send({ type: "user/rename", userId: u.id, name: name.trim() }, { quiet: true })} onDone={() => setEditing(null)}>
              保存
            </ActionButton>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setEditing(null), setName(u.name))}>
              やめる
            </button>
          </span>
        ) : (
          <span className="row">
            <b>{u.name}</b>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing("name")}>
              編集
            </button>
          </span>
        )}
      </td>
      <td className="nowrap">
        {editing === "id" ? (
          <span className="row">
            <input className="input mono" value={loginId} maxLength={40} onChange={(e) => setLoginId(e.target.value)} autoFocus autoComplete="off" aria-label="ID" />
            <ArmButton
              size="sm"
              variant="primary"
              disabled={!loginId.trim() || loginId.trim() === u.loginId}
              confirm={u.loginId ? <>{u.name} の ID を変更します（今のログインは切れます）</> : <>{u.name} の ID を設定します</>}
              confirmLabel="保存する"
              run={() => send({ type: "user/setLoginId", userId: u.id, loginId: loginId.trim() }, { quiet: true })}
              onDone={() => setEditing(null)}
            >
              保存
            </ArmButton>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setEditing(null), setLoginId(u.loginId ?? ""))}>
              やめる
            </button>
          </span>
        ) : (
          <span className="row">
            <span className="mono">{u.loginId ? (showId ? u.loginId : "••••••") : <Badge tone="warn">未設定</Badge>}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setLoginId(u.loginId ?? ""), setEditing("id"))}>
              {u.loginId ? "変更" : "設定"}
            </button>
          </span>
        )}
      </td>
      <td className="nowrap">
        {u.status === "active" ? <Badge tone="ok">勝ち残り</Badge> : <Badge tone="muted">敗退</Badge>}
        {u.left && <Badge tone="warn">途中退室</Badge>}
        {u.online ? <Badge tone="info">接続中</Badge> : null}
      </td>
      <td className="num">
        {u.validMedalCount} / {u.invalidMedalCount}
      </td>
      <td>
        <span className="row row-tight">
          <ArmCommand size="sm" disabled={!u.loginId} confirm={<>{u.name} のログインを無効にします（ID は同じまま。もう一度ログインが必要）</>} confirmLabel="無効にする" command={{ type: "user/revokeSessions", userId: u.id }}>
            ログイン無効化
          </ArmCommand>
          <ArmCommand size="sm" confirm={u.left ? <>{u.name} の途中退室を解除します</> : <>{u.name} を途中退室にします（敗退にはしません。投票・振り分けの対象外）</>} confirmLabel={u.left ? "解除" : "途中退室にする"} command={{ type: "user/setLeft", userId: u.id, left: !u.left }}>
            {u.left ? "退室を解除" : "途中退室"}
          </ArmCommand>
          <Fold title="例外" tone="warn">
            <span className="row row-tight">
              <ArmCommand
                size="sm"
                variant="danger"
                confirm={u.status === "active" ? <>{u.name} を敗退にします（名義のメダルが無効になります）</> : <>{u.name} を復活させ、勝ち残りに戻します（名義のメダルが有効に戻ります）</>}
                confirmLabel={u.status === "active" ? "敗退にする" : "復活させる"}
                command={{ type: "user/setStatus", userId: u.id, status: u.status === "active" ? "eliminated" : "active" }}
              >
                {u.status === "active" ? "敗退にする" : "復活させる"}
              </ArmCommand>
              <ArmButton size="sm" variant="danger" confirm={<>{u.name} を削除します（メダル・記録も消えます）</>} confirmLabel="削除する" run={() => send({ type: "user/delete", userId: u.id }, { quiet: true })}>
                削除
              </ArmButton>
            </span>
          </Fold>
        </span>
      </td>
    </tr>
  );
}

/** 封筒に入れるための一覧（表示名と ID）。印刷してもよい */
function PrintList({ onClose }: { onClose: () => void }) {
  const { view } = useAdmin();
  return (
    <div className="page print-list">
      <div className="row no-print">
        <button type="button" className="btn btn-default" onClick={onClose}>
          ← 参加者一覧に戻る
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          印刷する
        </button>
        <span className="muted small">ID が表示されています。周りに見られないよう注意してください。</span>
      </div>
      <div className="pw-cards">
        {view.users.map((u) => (
          <div key={u.id} className="pw-card">
            <div className="pw-card-name">{u.name}</div>
            <div className="pw-card-pw">{u.loginId ?? "（ID 未設定）"}</div>
            <div className="pw-card-note">HGT 参加者ページで、この ID を入力してください</div>
          </div>
        ))}
      </div>
    </div>
  );
}
