// 管理画面（デバッグ用）。サーバーの機能を一通り操作できることが目的で、見た目は後で作り直す
import { useState } from "react";
import type { Command } from "../../shared/commands";
import type { Game2AmountKind, Game2GroupNo } from "../../shared/games/game2";
import type { ScreenId } from "../../shared/types";
import type { AdminView } from "../../shared/views";
import { ErrorToast, Section, SingleInputLogin, StatusBadge } from "../components/Common";
import { useGameConnection } from "../lib/connection";
import { load, save } from "../lib/storage";

const KEY_KEY = "liargame.adminKey";
const SCREENS: { id: ScreenId; label: string }[] = [
  { id: "waiting", label: "待機画面" },
  { id: "game1", label: "英雄ゲーム" },
  { id: "game2", label: "密輸ゲーム" },
  { id: "game3", label: "少数決" },
];

export function AdminPage() {
  const [key, setKey] = useState<string | null>(() => load(KEY_KEY));
  const conn = useGameConnection<AdminView>(key ? { role: "admin", key } : null);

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
  const view = conn.view;
  return (
    <>
      <header>
        <span className="grow">
          管理画面 <StatusBadge status={conn.status} />
        </span>
        <button disabled={!view?.canUndo} onClick={() => conn.send({ type: "admin/undo" })}>
          ↶ 直前の操作を取り消す
        </button>
      </header>
      <main>{view ? <AdminBody view={view} send={conn.send} /> : <p>読み込み中…</p>}</main>
      <ErrorToast message={conn.error} />
    </>
  );
}

type Send = (c: Command) => void;

function AdminBody({ view, send }: { view: AdminView; send: Send }) {
  const userIds = view.users.map((u) => u.id);
  return (
    <>
      <Section title="進行（全員の画面を切り替え）">
        {SCREENS.map((s) => (
          <button key={s.id} className={view.screen === s.id ? "active" : ""} onClick={() => send({ type: "flow/setScreen", screen: s.id })}>
            {s.label}
          </button>
        ))}
      </Section>

      <UsersSection view={view} send={send} />
      <MedalsSection view={view} send={send} userIds={userIds} />
      <Game2Section view={view} send={send} />

      <Section title="英雄ゲーム / 少数決（未実装）">
        <p className="muted">
          英雄ゲーム：{view.game1.phase}（turn {view.game1.turn}）／ 少数決：{view.game3.phase}（turn {view.game3.turn}）
        </p>
      </Section>

      <Section title="操作ログ（新しい順）">
        <table>
          <tbody>
            {view.logs.map((l) => (
              <tr key={l.seq}>
                <td className="muted">{new Date(l.at).toLocaleTimeString()}</td>
                <td>{l.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </>
  );
}

function UsersSection({ view, send }: { view: AdminView; send: Send }) {
  const [bulk, setBulk] = useState("");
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
  return (
    <Section title={`ユーザー（${view.users.length}人 / オンライン ${view.users.filter((u) => u.online).length}人）`}>
      <textarea rows={3} cols={40} placeholder={"1行に1人「ID,名前」\nuser01,山田\nuser02,佐藤"} value={bulk} onChange={(e) => setBulk(e.target.value)} />
      <button onClick={create}>まとめて作成</button>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>名前</th>
            <th>状態</th>
            <th>接続</th>
            <th>有効メダル</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {view.users.map((u) => (
            <tr key={u.id}>
              <td>{u.id}</td>
              <td>{u.name}</td>
              <td className={u.status === "active" ? "" : "invalid"}>
                {u.status === "active" ? "有効" : `敗退（${u.eliminatedIn}）`}
              </td>
              <td>{u.online ? "●" : <span className="muted">-</span>}</td>
              <td>{u.validMedalCount}</td>
              <td>
                <button onClick={() => send({ type: "user/setStatus", userId: u.id, status: u.status === "active" ? "eliminated" : "active" })}>
                  {u.status === "active" ? "敗退にする" : "復活させる"}
                </button>
                <button onClick={() => confirm(`${u.id} を削除しますか？`) && send({ type: "user/delete", userId: u.id })}>削除</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function UserSelect({ ids, value, onChange }: { ids: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">選択</option>
      {ids.map((id) => (
        <option key={id} value={id}>
          {id}
        </option>
      ))}
    </select>
  );
}

function MedalsSection({ view, send, userIds }: { view: AdminView; send: Send; userIds: string[] }) {
  const [initial, setInitial] = useState(String(view.medals.initialCount));
  const [t, setT] = useState({ from: "", to: "", owner: "", count: "1" });
  const [x, setX] = useState({ a: "", b: "", aOwner: "", aCount: "1", bOwner: "", bCount: "1" });
  return (
    <Section title="メダル">
      <div>
        初期枚数 <input type="number" value={initial} onChange={(e) => setInitial(e.target.value)} style={{ width: 80 }} />
        <button onClick={() => send({ type: "medal/setInitialCount", count: Number(initial) })}>設定</button>
        <button onClick={() => confirm("全員のメダルを初期状態に戻しますか？") && send({ type: "medal/resetAll" })}>全員を初期状態に戻す</button>
      </div>
      <div>
        移動：
        <UserSelect ids={userIds} value={t.from} onChange={(from) => setT({ ...t, from })} />→
        <UserSelect ids={userIds} value={t.to} onChange={(to) => setT({ ...t, to })} />
        メダルの種類 <UserSelect ids={userIds} value={t.owner} onChange={(owner) => setT({ ...t, owner })} />
        <input type="number" value={t.count} onChange={(e) => setT({ ...t, count: e.target.value })} style={{ width: 70 }} />枚
        <button onClick={() => send({ type: "medal/transfer", from: t.from, to: t.to, owner: t.owner, count: Number(t.count) })}>移動</button>
      </div>
      <div>
        交換：
        <UserSelect ids={userIds} value={x.a} onChange={(a) => setX({ ...x, a })} />が
        <UserSelect ids={userIds} value={x.aOwner} onChange={(aOwner) => setX({ ...x, aOwner })} />
        <input type="number" value={x.aCount} onChange={(e) => setX({ ...x, aCount: e.target.value })} style={{ width: 60 }} />枚 ⇔
        <UserSelect ids={userIds} value={x.b} onChange={(b) => setX({ ...x, b })} />が
        <UserSelect ids={userIds} value={x.bOwner} onChange={(bOwner) => setX({ ...x, bOwner })} />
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
      <details>
        <summary>保有状況の一覧（行：持っている人 / 列：メダルの種類。セルをクリックで直接編集）</summary>
        <table>
          <thead>
            <tr>
              <th></th>
              {userIds.map((id) => (
                <th key={id}>{id}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {userIds.map((holder) => (
              <tr key={holder}>
                <th>{holder}</th>
                {userIds.map((owner) => {
                  const count = view.medals.holdings[holder]?.[owner] ?? 0;
                  return (
                    <td
                      key={owner}
                      style={{ cursor: "pointer" }}
                      onClick={() => {
                        const v = prompt(`${holder} が持つ ${owner} のメダルの枚数`, String(count));
                        if (v !== null) send({ type: "medal/set", holder, owner, count: Number(v) });
                      }}
                    >
                      {count || <span className="muted">0</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Section>
  );
}

function Game2Section({ view, send }: { view: AdminView; send: Send }) {
  const g = view.game2;
  const [amount, setAmount] = useState({ group: "0", kind: "cash", value: "0" });
  const assigned = new Set(g.groups.flatMap((gr) => gr.members.map((m) => m.id)));
  return (
    <Section title={`密輸ゲーム（${g.phase}）`}>
      <div>
        <button onClick={() => send({ type: "game2/autoAssign" })}>有効なユーザーを自動で振り分け</button>
        {(["setup", "playing", "finished"] as const).map((p) => (
          <button key={p} className={g.phase === p ? "active" : ""} onClick={() => send({ type: "game2/setPhase", phase: p })}>
            {p}
          </button>
        ))}
      </div>
      <div className="grid2">
        {g.groups.map((gr) => (
          <div key={gr.no} style={{ border: "1px solid #ccc", padding: 8 }}>
            <b>{gr.name}</b>
            {g.winner === gr.no && " 🏆"} 所持金 {gr.cash} / 密輸額 {gr.smuggled}
            <div>
              {gr.members.map((m) => (
                <button key={m.id} title="クリックで相手グループへ" onClick={() => send({ type: "game2/assign", userId: m.id, group: (1 - gr.no) as Game2GroupNo })}>
                  {m.name}
                </button>
              ))}
            </div>
            <button onClick={() => confirm(`${gr.name}の勝利を確定しますか？（相手グループは敗退）`) && send({ type: "game2/settle", winner: gr.no })}>
              このグループの勝利を確定
            </button>
          </div>
        ))}
      </div>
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
        <input type="number" value={amount.value} onChange={(e) => setAmount({ ...amount, value: e.target.value })} style={{ width: 100 }} />
        <button onClick={() => send({ type: "game2/setAmount", group: Number(amount.group) as Game2GroupNo, kind: amount.kind as Game2AmountKind, amount: Number(amount.value) })}>
          この値にする
        </button>
        <button onClick={() => send({ type: "game2/addAmount", group: Number(amount.group) as Game2GroupNo, kind: amount.kind as Game2AmountKind, delta: Number(amount.value) })}>
          この値を足す
        </button>
      </div>
      <p className="muted">
        未所属：
        {view.users
          .filter((u) => !assigned.has(u.id))
          .map((u) => (
            <button key={u.id} onClick={() => send({ type: "game2/assign", userId: u.id, group: 0 })}>
              {u.name}
            </button>
          ))}
      </p>
    </Section>
  );
}
