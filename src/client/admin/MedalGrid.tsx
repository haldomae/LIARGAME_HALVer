// メダルのマス目：全参加者の「誰が（行）・誰の名義のメダルを（列）・何枚持っているか」を一覧にし、
// マス目をクリックして枚数を直接書き換える（管理者による修正用。取引の記録には残らず、操作履歴に残る）
import { useMemo, useRef, useState } from "react";
import type { AdminUserRow } from "../../shared/views";
import { Badge, Card, useAdmin } from "./ui";

/** 編集中のマス目 */
interface Editing {
  holder: string;
  owner: string;
  value: string;
}

export function MedalGrid() {
  const { view, send } = useAdmin();
  const [query, setQuery] = useState("");
  const [filterColumns, setFilterColumns] = useState(false);
  const [hideEmpty, setHideEmpty] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Esc で取り消したとき、続けて起きる blur で反映しないための印
  const cancelled = useRef(false);
  const holdings = view.medals.holdings;

  // 名前・ID で絞り込む（行。チェックすれば列も）
  const match = useMemo(() => {
    const k = query.trim().toLowerCase();
    return (u: AdminUserRow) => !k || u.name.toLowerCase().includes(k) || u.id.toLowerCase().includes(k) || (u.loginId ?? "").toLowerCase().includes(k);
  }, [query]);
  const rows = view.users.filter((u) => match(u) && (!hideEmpty || u.validMedalCount + u.invalidMedalCount > 0));
  const columns = filterColumns ? view.users.filter(match) : view.users;

  // 反映は blur のときだけ行う（Enter は blur させる）。Enter と blur の両方で送られて二重になるのを防ぐため
  const commit = async (e: Editing) => {
    setEditing(null);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const before = holdings[e.holder]?.[e.owner] ?? 0;
    const count = e.value.trim() === "" ? 0 : Number(e.value);
    if (!Number.isInteger(count) || count < 0) {
      setMessage({ ok: false, text: "枚数は0以上の整数で入力してください" });
      return;
    }
    if (count === before) return;
    const err = await send({ type: "medal/set", holder: e.holder, owner: e.owner, count }, { quiet: true });
    const name = (id: string) => view.users.find((u) => u.id === id)?.name ?? id;
    setMessage(err ? { ok: false, text: err } : { ok: true, text: `${name(e.holder)} が持つ ${name(e.owner)}名義のメダルを ${before} → ${count} 枚にしました` });
  };

  return (
    <Card
      tone="focus"
      title="全員のメダル（マス目で直接編集）"
      actions={<input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="名前・ID で絞り込み" aria-label="参加者の絞り込み" />}
    >
      <p className="muted small">
        行が「持っている人」、列が「メダルの名義」です。マス目をクリックして枚数を入力し、Enter（またはほかの場所をクリック）で反映します。Esc で取り消します。
        取引の履歴には残らず、操作履歴に残ります（右上の「取り消す」で戻せます）。
      </p>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={filterColumns} onChange={(e) => setFilterColumns(e.target.checked)} />
          列（名義）も同じ条件で絞り込む
        </label>
        <label className="check">
          <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
          メダルを持っていない人の行を隠す
        </label>
        {message && <span className={`act-result ${message.ok ? "is-ok" : "is-ng"}`}>{message.ok ? `✓ ${message.text}` : message.text}</span>}
      </div>
      {rows.length === 0 || columns.length === 0 ? (
        <p className="muted">該当する参加者がいません</p>
      ) : (
        <div className="medal-grid-wrap">
          <table className="medal-grid">
            <thead>
              <tr>
                <th className="mg-corner">持っている人 ＼ 名義</th>
                <th className="num">有効</th>
                <th className="num">無効</th>
                {columns.map((o) => (
                  <th key={o.id} className={`mg-owner ${o.status === "active" ? "" : "is-out"}`} title={`${o.name}（${o.id}）名義${o.status === "active" ? "" : "・無効"}`}>
                    {o.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id} className={h.status === "active" ? "" : "is-out"}>
                  <th className="mg-holder" title={h.id}>
                    {h.name} {h.status !== "active" && <Badge tone="muted">敗退</Badge>}
                  </th>
                  <td className="num">{h.validMedalCount}</td>
                  <td className="num">{h.invalidMedalCount}</td>
                  {columns.map((o) => {
                    const n = holdings[h.id]?.[o.id] ?? 0;
                    const isEditing = editing?.holder === h.id && editing.owner === o.id;
                    const cls = ["mg-cell", o.status === "active" ? "" : "is-out", h.id === o.id ? "is-self" : "", n > 0 ? "has" : ""].filter(Boolean).join(" ");
                    return (
                      <td key={o.id} className={cls} title={`${h.name} が持つ ${o.name}名義：${n} 枚`} onClick={() => !isEditing && setEditing({ holder: h.id, owner: o.id, value: String(n) })}>
                        {isEditing ? (
                          <input
                            className="input mg-input"
                            inputMode="numeric"
                            autoFocus
                            value={editing.value}
                            aria-label={`${h.name} が持つ ${o.name}名義のメダルの枚数`}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => setEditing({ ...editing, value: e.target.value.replace(/[^\d]/g, "") })}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") cancelled.current = true;
                              if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                            }}
                            onBlur={() => void commit(editing)}
                          />
                        ) : n > 0 ? (
                          n
                        ) : (
                          ""
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
