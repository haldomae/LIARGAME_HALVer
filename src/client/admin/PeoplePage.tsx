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
      <Fold id="people-bulk" title="まとめて追加" hint="表示名と ID の一覧を貼り付けて、一度に登録（登録済みの表示名の人は ID を設定）" defaultOpen={view.users.some((u) => !u.loginId)}>
        <BulkAdd />
      </Fold>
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
          <table className="tbl people-table">
            <colgroup>
              <col className="c-name" />
              <col className="c-id" />
              <col className="c-status" />
              <col className="c-medal" />
              <col className="c-ops" />
            </colgroup>
            <thead>
              <tr>
                <th>表示名</th>
                <th>ID（ログイン用）</th>
                <th>状態</th>
                <th className="num">有効 / 無効</th>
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
      <div className="add-row">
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

type BulkRow = { line: number; name: string; loginId: string; kind: "new" | "set" | "change" | "same" | "error"; note: string };

/** ID を比べる形（サーバーと同じ：全角→半角・小文字・英数字だけ） */
const canon = (x: string) => x.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");

/** 貼り付けた一覧を読み取り、1行ずつ結果を出す（最終的な確認はサーバーが行う） */
function parseBulk(text: string, users: AdminUserRow[]): BulkRow[] {
  const byName = new Map(users.map((u) => [u.name, u]));
  const lines = text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), i: i + 1 })).filter((x) => x.l);
  const rows: BulkRow[] = lines
    .map(({ l, i }) => {
      const [rawName = "", rawId = ""] = l.split(/\t|,|，|、/).map((x) => x.trim());
      return { line: i, name: rawName, loginId: rawId };
    })
    // 見出しの行（表示名,ID）は読み飛ばす
    .filter((r) => !(r.name === "表示名" && /^id$/i.test(r.loginId)))
    .map((r) => ({ ...r, kind: "new" as BulkRow["kind"], note: "" }));
  const nameCount = new Map<string, number>();
  const idCount = new Map<string, number>();
  for (const r of rows) {
    nameCount.set(r.name, (nameCount.get(r.name) ?? 0) + 1);
    idCount.set(canon(r.loginId), (idCount.get(canon(r.loginId)) ?? 0) + 1);
  }
  const changing = new Set(rows.map((r) => byName.get(r.name)?.id).filter(Boolean));
  const otherIds = new Map(users.filter((u) => u.loginId && !changing.has(u.id)).map((u) => [canon(u.loginId!), u.name]));
  for (const r of rows) {
    const existing = byName.get(r.name);
    const c = canon(r.loginId);
    const err = !r.name
      ? "表示名がありません"
      : r.name.length > 30
        ? "表示名が長すぎます（30文字まで）"
        : !r.loginId
          ? "ID がありません（「表示名,ID」の形で入力）"
          : c.length < 4
            ? "ID は英数字4文字以上"
            : (nameCount.get(r.name) ?? 0) > 1
              ? "表示名が一覧の中で重複"
              : (idCount.get(c) ?? 0) > 1
                ? "ID が一覧の中で重複"
                : otherIds.has(c)
                  ? `ID が「${otherIds.get(c)}」と重複`
                  : null;
    if (err) Object.assign(r, { kind: "error", note: err });
    else if (!existing) Object.assign(r, { kind: "new", note: "新しく登録" });
    else if (!existing.loginId) Object.assign(r, { kind: "set", note: "登録済みの人に ID を設定" });
    else if (existing.loginId === r.loginId) Object.assign(r, { kind: "same", note: "変更なし" });
    else Object.assign(r, { kind: "change", note: "登録済みの人の ID を変更（今のログインは切れる）" });
  }
  return rows;
}

function BulkAdd() {
  const { view, send } = useAdmin();
  const [text, setText] = useState("");
  const rows = useMemo(() => parseBulk(text, view.users), [text, view.users]);
  const errors = rows.filter((r) => r.kind === "error").length;
  const count = (k: BulkRow["kind"]) => rows.filter((r) => r.kind === k).length;
  return (
    <div className="stack">
      <p className="muted small">
        1行に1人、「表示名,ID」の形で入力するか、表計算ソフトから2列（表示名・ID）をコピーして貼り付けてください。表示名がすでに登録されている人は、その人の ID を設定・変更します。1行でも問題があれば、何も反映しません。
      </p>
      <textarea className="input textarea mono" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"山田 太郎,hgt-7k3m\n佐藤 花子,hgt-p9x2"} aria-label="表示名と ID の一覧" />
      {rows.length > 0 && (
        <>
          <div className="row">
            <Badge tone="info">新規 {count("new")}</Badge>
            <Badge tone="ok">ID を設定 {count("set")}</Badge>
            <Badge tone="warn">ID を変更 {count("change")}</Badge>
            <Badge tone="muted">変更なし {count("same")}</Badge>
            {errors > 0 && <Badge tone="danger">問題あり {errors}</Badge>}
          </div>
          <div className="table-wrap bulk-preview">
            <table className="tbl tbl-compact">
              <thead>
                <tr>
                  <th className="num">行</th>
                  <th>表示名</th>
                  <th>ID</th>
                  <th>結果</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.kind === "error" ? "is-error" : ""}>
                    <td className="num">{r.line}</td>
                    <td>{r.name || "-"}</td>
                    <td className="mono">{r.loginId || "-"}</td>
                    <td className={r.kind === "error" ? "danger-text" : r.kind === "change" ? "warn-text" : ""}>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <ArmButton
        variant="primary"
        reason={rows.length === 0 ? "一覧を入力してください" : errors > 0 ? `問題のある行が ${errors} 行あります` : null}
        confirm={
          <>
            新しく {count("new")} 人を登録し、{count("set") + count("change")} 人の ID を設定・変更します
          </>
        }
        confirmLabel="まとめて反映する"
        run={() => send({ type: "user/import", rows: rows.map((r) => ({ name: r.name, loginId: r.loginId })) }, { quiet: true })}
        onDone={() => setText("")}
        doneText="反映しました"
      >
        まとめて反映する（{rows.length} 行）
      </ArmButton>
    </div>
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
          <span className="cell-edit">
            <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoFocus aria-label="表示名" />
            <ActionButton size="sm" variant="primary" disabled={!name.trim() || name.trim() === u.name} run={() => send({ type: "user/rename", userId: u.id, name: name.trim() }, { quiet: true })} onDone={() => setEditing(null)}>
              保存
            </ActionButton>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setEditing(null), setName(u.name))}>
              やめる
            </button>
          </span>
        ) : (
          <span className="cell-line">
            <b className="cell-text" title={u.name}>
              {u.name}
            </b>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing("name")}>
              編集
            </button>
          </span>
        )}
      </td>
      <td>
        {editing === "id" ? (
          <span className="cell-edit">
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
          <span className="cell-line">
            <span className="cell-text mono" title={showId && u.loginId ? u.loginId : undefined}>
              {u.loginId ? (showId ? u.loginId : "••••••") : <Badge tone="warn">未設定</Badge>}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setLoginId(u.loginId ?? ""), setEditing("id"))}>
              {u.loginId ? "変更" : "設定"}
            </button>
          </span>
        )}
      </td>
      <td className="cell-badges">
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
