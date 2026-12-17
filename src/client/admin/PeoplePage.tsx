// 参加者管理：登録（パスワードを自動発行）・表示名の編集・パスワードの再発行・ログインの無効化・途中退室・敗退/復活（例外）
// パスワードは管理画面にだけ届く。初期は伏せて表示し、封筒に入れるときだけ表示する
import { useMemo, useState } from "react";
import type { AdminUserRow } from "../../shared/views";
import { ActionButton, ArmButton, ArmCommand, Badge, Card, CommandButton, Field, Fold, useAdmin } from "./ui";

export function PeoplePage() {
  const { view } = useAdmin();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "eliminated" | "left" | "offline">("all");
  const [showPw, setShowPw] = useState(false);
  const [printing, setPrinting] = useState(false);
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return view.users.filter(
      (u) =>
        (!k || u.name.toLowerCase().includes(k) || u.id.toLowerCase().includes(k)) &&
        (filter === "all" || (filter === "active" && u.status === "active") || (filter === "eliminated" && u.status === "eliminated") || (filter === "left" && u.left) || (filter === "offline" && !u.online)),
    );
  }, [view.users, q, filter]);
  const active = view.users.filter((u) => u.status === "active").length;
  const missing = view.users.filter((u) => !u.password).length;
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
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="名前・IDで検索" aria-label="参加者の検索" />
            <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="絞り込み">
              <option value="all">すべて</option>
              <option value="active">勝ち残り</option>
              <option value="eliminated">敗退</option>
              <option value="left">途中退室</option>
              <option value="offline">未接続</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
              パスワードを表示
            </label>
            <button type="button" className="btn btn-default btn-sm" onClick={() => setPrinting(true)}>
              封筒用の一覧
            </button>
          </span>
        }
      >
        {missing > 0 && (
          <p className="note note-warn">
            パスワードのない参加者が {missing} 人います（以前に登録した人）。
            <CommandButton size="sm" variant="primary" command={{ type: "user/issueMissingPasswords" }}>
              まとめて発行
            </CommandButton>
          </p>
        )}
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>ID</th>
                <th>表示名</th>
                <th>状態</th>
                <th className="num">有効 / 無効メダル</th>
                <th>パスワード</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <PersonRow key={u.id} u={u} showPw={showPw} />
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
  const { view, send } = useAdmin();
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const lastUser = view.users.find((u) => u.id === last);
  return (
    <Card title="参加者を登録">
      <div className="row">
        <Field label="表示名（学生の名前）">
          <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="例：山田 太郎" />
        </Field>
        <Field label="参加者ID（省略すると自動）" hint="英数字。後から変えられません">
          <input className="input" value={id} maxLength={32} onChange={(e) => setId(e.target.value)} placeholder="例：p075" />
        </Field>
        <ActionButton
          variant="primary"
          disabled={!name.trim()}
          run={async () => {
            const before = new Set(view.users.map((u) => u.id));
            const r = await send({ type: "user/create", users: [{ name: name.trim(), ...(id.trim() ? { id: id.trim() } : {}) }] }, { quiet: true });
            if (!r) {
              setLast(id.trim() || `__new__:${[...before].join(",")}`);
              setName("");
              setId("");
            }
            return r;
          }}
          doneText="登録しました"
        >
          登録してパスワードを発行
        </ActionButton>
      </div>
      <NewPassword last={last} lastUser={lastUser} />
    </Card>
  );
}

/** 直前に登録した人のパスワード（封筒に入れるため大きく出す） */
function NewPassword({ last, lastUser }: { last: string | null; lastUser: AdminUserRow | undefined }) {
  const { view } = useAdmin();
  let u = lastUser;
  if (!u && last?.startsWith("__new__:")) {
    const before = new Set(last.slice(8).split(","));
    u = view.users.find((x) => !before.has(x.id));
  }
  if (!u?.password) return null;
  return (
    <div className="new-pw">
      <span>
        {u.name}（{u.id}）のパスワード：
      </span>
      <code className="pw-big">{u.password}</code>
    </div>
  );
}

function PersonRow({ u, showPw }: { u: AdminUserRow; showPw: boolean }) {
  const { send } = useAdmin();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(u.name);
  return (
    <tr className={u.status === "eliminated" ? "is-out" : ""}>
      <td className="mono">{u.id}</td>
      <td>
        {editing ? (
          <span className="row">
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoFocus aria-label="表示名" />
            <ActionButton size="sm" variant="primary" disabled={!name.trim() || name.trim() === u.name} run={() => send({ type: "user/rename", userId: u.id, name: name.trim() }, { quiet: true })} onDone={() => setEditing(false)}>
              保存
            </ActionButton>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setEditing(false), setName(u.name))}>
              やめる
            </button>
          </span>
        ) : (
          <span className="row">
            <b>{u.name}</b>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
              編集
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
      <td className="mono nowrap">{u.password ? (showPw ? u.password : "••••••••") : <span className="muted">未発行</span>}</td>
      <td>
        <span className="row row-tight">
          <ArmCommand size="sm" confirm={<>{u.name} のパスワードを作り直します（今のログインはすべて切れます）</>} confirmLabel="再発行" command={{ type: "user/issuePassword", userId: u.id }}>
            再発行
          </ArmCommand>
          <ArmCommand size="sm" disabled={!u.password} confirm={<>{u.name} のログインを無効にします（パスワードは同じまま。もう一度ログインが必要）</>} confirmLabel="無効にする" command={{ type: "user/revokeSessions", userId: u.id }}>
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
              <ArmButton
                size="sm"
                variant="danger"
                confirm={<>{u.name} を削除します（メダル・記録も消えます）</>}
                confirmLabel="削除する"
                run={() => send({ type: "user/delete", userId: u.id }, { quiet: true })}
              >
                削除
              </ArmButton>
            </span>
          </Fold>
        </span>
      </td>
    </tr>
  );
}

/** 封筒に入れるための一覧（ID・表示名・パスワード）。印刷してもよい */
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
        <span className="muted small">パスワードが表示されています。周りに見られないよう注意してください。</span>
      </div>
      <div className="pw-cards">
        {view.users.map((u) => (
          <div key={u.id} className="pw-card">
            <div className="pw-card-name">{u.name}</div>
            <div className="pw-card-id">ID：{u.id}</div>
            <div className="pw-card-pw">{u.password ?? "（未発行）"}</div>
            <div className="pw-card-note">HGT 参加者ページで、このパスワードを入力してください</div>
          </div>
        ))}
      </div>
    </div>
  );
}
