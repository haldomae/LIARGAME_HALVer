// 操作履歴（新しい順・直近50件）。誰が・いつ・何をしたか
import { useMemo, useState } from "react";
import { Card, useAdmin } from "./ui";

export function HistoryPage() {
  const { view } = useAdmin();
  const [q, setQ] = useState("");
  const logs = useMemo(() => {
    const k = q.trim();
    return k ? view.logs.filter((l) => l.summary.includes(k) || (l.operator ?? "").includes(k)) : view.logs;
  }, [view.logs, q]);
  return (
    <div className="page">
      <Card title="操作履歴（新しい順・直近50件）" actions={<input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="内容・操作者で検索" aria-label="履歴の検索" />}>
        {logs.length === 0 ? (
          <p className="muted">該当する操作はありません</p>
        ) : (
          <div className="table-wrap">
            <table className="tbl tbl-compact">
              <thead>
                <tr>
                  <th>時刻</th>
                  <th>操作者</th>
                  <th>内容</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.seq} className={l.commandType === "admin/undo" ? "is-out" : ""}>
                    <td className="nowrap">{new Date(l.at).toLocaleTimeString()}</td>
                    <td className="nowrap">{l.operator ?? (l.actor === "admin" ? "-" : l.actor)}</td>
                    <td>{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">直前の操作は、上の「取り消す」で戻せます（参加者の操作の後は取り消せません）。それ以前の操作は、各ページの修正用の操作で直してください。</p>
      </Card>
    </div>
  );
}
