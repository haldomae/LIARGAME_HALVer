// メダル取引（紙のチケットの受付）。しん先生がチケットを見ながら短時間で処理できるように：
// 譲渡元・譲渡先を名前で検索 → それぞれの保有メダルに枚数を入れる → 取引前後を確認 → 1回の確定で反映 → すぐ次のチケットへ
import { useMemo, useRef, useState } from "react";
import type { AdminUserRow, MedalItem, MedalTradeRecord } from "../../shared/views";
import { MedalGrid } from "./MedalGrid";
import { ArmButton, Badge, Card, Field, UserPicker, useAdmin, useNameOf } from "./ui";

type Qty = Record<string, string>;

export function TradePage() {
  const { view } = useAdmin();
  const [mode, setMode] = useState<"trade" | "consume" | "grid">("trade");
  const restricted = restrictionText(view);
  return (
    <div className="page">
      {restricted && (
        <div className="note note-danger">
          <b>{restricted}</b>：取引は原則受け付けません。運営の判断で反映する場合だけ「例外として反映」にチェックしてください（記録に【例外】と残ります）。
        </div>
      )}
      <div className="seg seg-lg">
        <button type="button" className={`seg-item ${mode === "trade" ? "is-selected" : ""}`} onClick={() => setMode("trade")}>
          取引（譲渡・交換）
        </button>
        <button type="button" className={`seg-item ${mode === "consume" ? "is-selected" : ""}`} onClick={() => setMode("consume")}>
          メダル消費（公式アイテムとの交換など）
        </button>
        <button type="button" className={`seg-item ${mode === "grid" ? "is-selected" : ""}`} onClick={() => setMode("grid")}>
          全員のメダル（マス目で直接編集）
        </button>
      </div>
      {mode === "trade" && <TradeForm restricted={!!restricted} />}
      {mode === "consume" && <ConsumeForm restricted={!!restricted} />}
      {mode === "grid" && <MedalGrid />}
      {mode !== "grid" && <TradeHistory />}
    </div>
  );
}

function restrictionText(view: ReturnType<typeof useAdmin>["view"]): string | null {
  if (view.final.frozen) return "最終ランキングを確定済み";
  if (view.medals.tradingClosed) return "メダル取引は締切済み";
  if (view.game2.phase === "playing") return "密輸ゲームの進行中";
  return null;
}

/** 保有メダルの一覧（名義・枚数・有効/無効）に、渡す枚数を入れる欄を付ける */
function Holdings(props: { user: AdminUserRow; qty: Qty; onQty: (q: Qty) => void; title: string }) {
  const { view } = useAdmin();
  const nameOf = useNameOf();
  const valid = new Set(view.users.filter((u) => u.status === "active").map((u) => u.id));
  const held = Object.entries(view.medals.holdings[props.user.id] ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(valid.has(b[0])) - Number(valid.has(a[0])) || b[1] - a[1]);
  return (
    <div className="holdings">
      <div className="holdings-head">
        <b>{props.title}</b>
        <span className="muted">
          有効 {props.user.validMedalCount} 枚・無効 {props.user.invalidMedalCount} 枚
        </span>
      </div>
      {held.length === 0 ? (
        <p className="muted">メダルを持っていません</p>
      ) : (
        <table className="tbl tbl-compact">
          <thead>
            <tr>
              <th>名義</th>
              <th className="num">保有</th>
              <th className="num">渡す枚数</th>
            </tr>
          </thead>
          <tbody>
            {held.map(([owner, n]) => {
              const v = props.qty[owner] ?? "";
              const over = Number(v) > n;
              return (
                <tr key={owner} className={valid.has(owner) ? "" : "is-out"}>
                  <td>
                    {nameOf(owner)}名義 {valid.has(owner) ? <Badge tone="ok">有効</Badge> : <Badge tone="muted">無効</Badge>}
                  </td>
                  <td className="num">{n}</td>
                  <td className="num">
                    <input
                      className={`input input-num ${over ? "is-error" : ""}`}
                      inputMode="numeric"
                      value={v}
                      placeholder="0"
                      aria-label={`${nameOf(owner)}名義のメダルを渡す枚数`}
                      onChange={(e) => props.onQty({ ...props.qty, [owner]: e.target.value.replace(/[^\d]/g, "") })}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => props.onQty({ ...props.qty, [owner]: String(n) })}>
                      全部
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function toItems(q: Qty): MedalItem[] {
  return Object.entries(q)
    .map(([owner, v]) => ({ owner, count: Number(v) || 0 }))
    .filter((x) => x.count > 0);
}

/** 取引の前後の保有（有効・無効・ポイント）を計算する */
function after(view: ReturnType<typeof useAdmin>["view"], id: string, give: MedalItem[], get: MedalItem[]) {
  const valid = new Set(view.users.filter((u) => u.status === "active").map((u) => u.id));
  const h = { ...(view.medals.holdings[id] ?? {}) };
  for (const it of give) h[it.owner] = (h[it.owner] ?? 0) - it.count;
  for (const it of get) h[it.owner] = (h[it.owner] ?? 0) + it.count;
  let v = 0;
  let inv = 0;
  for (const [o, n] of Object.entries(h)) {
    if (valid.has(o)) v += n;
    else inv += n;
  }
  return { valid: v, invalid: inv };
}

function TradeForm({ restricted }: { restricted: boolean }) {
  const { view, send } = useAdmin();
  const nameOf = useNameOf();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [qa, setQa] = useState<Qty>({});
  const [qb, setQb] = useState<Qty>({});
  const [note, setNote] = useState("");
  const [exception, setException] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const ua = view.users.find((u) => u.id === a);
  const ub = view.users.find((u) => u.id === b);
  const ga = toItems(qa);
  const gb = toItems(qb);
  const per = view.scoring.mode === "count" ? view.scoring.pointsPerMedal : null;
  const over = (u: AdminUserRow | undefined, items: MedalItem[]) => items.some((it) => it.count > (view.medals.holdings[u?.id ?? ""]?.[it.owner] ?? 0));
  const error = !ua || !ub ? "譲渡元と譲渡先を選んでください" : ga.length + gb.length === 0 ? "移動するメダルの枚数を入れてください" : over(ua, ga) || over(ub, gb) ? "保有枚数を超えています" : restricted && !exception ? "今は取引を受け付けていません（例外として反映する場合はチェック）" : null;
  const reset = () => {
    setA("");
    setB("");
    setQa({});
    setQb({});
    setNote("");
    setException(false);
    setTimeout(() => firstRef.current?.focus(), 50);
  };
  const summary = (items: MedalItem[]) => items.map((it) => `${nameOf(it.owner)}名義×${it.count}`).join("・");
  return (
    <Card tone="focus" title="取引の入力（紙のチケット）">
      <div className="grid2">
        <div className="stack">
          <Field label="譲渡元（A）">
            <UserPicker users={view.users} value={a} onChange={(id) => (setA(id), setQa({}))} exclude={b ? [b] : []} autoFocus inputRef={firstRef} />
          </Field>
          {ua && <Holdings user={ua} qty={qa} onQty={setQa} title={`${ua.name} → ${ub?.name ?? "B"} に渡すメダル`} />}
        </div>
        <div className="stack">
          <Field label="譲渡先（B）">
            <UserPicker users={view.users} value={b} onChange={(id) => (setB(id), setQb({}))} exclude={a ? [a] : []} />
          </Field>
          {ub && <Holdings user={ub} qty={qb} onQty={setQb} title={`${ub.name} → ${ua?.name ?? "A"} に渡すメダル（交換のときだけ）`} />}
        </div>
      </div>
      {ua && ub && ga.length + gb.length > 0 && (
        <div className="trade-preview">
          <b>取引の内容</b>
          {ga.length > 0 && (
            <p>
              {ua.name} → {ub.name}：{summary(ga)}
            </p>
          )}
          {gb.length > 0 && (
            <p>
              {ub.name} → {ua.name}：{summary(gb)}
            </p>
          )}
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th></th>
                <th className="num">有効メダル（前 → 後）</th>
                <th className="num">無効メダル（前 → 後）</th>
                {per !== null && <th className="num">ポイント（後）</th>}
              </tr>
            </thead>
            <tbody>
              {[
                [ua, after(view, ua.id, ga, gb)],
                [ub, after(view, ub.id, gb, ga)],
              ].map(([u, x]) => {
                const user = u as AdminUserRow;
                const r = x as { valid: number; invalid: number };
                return (
                  <tr key={user.id}>
                    <td>
                      <b>{user.name}</b>
                    </td>
                    <td className="num">
                      {user.validMedalCount} → <b>{r.valid}</b>
                    </td>
                    <td className="num">
                      {user.invalidMedalCount} → <b>{r.invalid}</b>
                    </td>
                    {per !== null && <td className="num">{(r.valid * per).toLocaleString("ja-JP")}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="row">
        <Field label="メモ（チケット番号など・任意）">
          <input className="input" value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} placeholder="例：No.12" />
        </Field>
        {restricted && (
          <label className="check check-danger">
            <input type="checkbox" checked={exception} onChange={(e) => setException(e.target.checked)} />
            例外として反映する（運営の判断）
          </label>
        )}
      </div>
      <div className="row">
        <ArmButton
          variant="primary"
          size="lg"
          reason={error}
          confirm={<>この内容で取引を反映します（全部まとめて反映し、1つでも足りなければ何も反映しません）</>}
          confirmLabel="取引を確定する"
          run={() => send({ type: "medal/trade", a, b, aGives: ga, bGives: gb, note, exception }, { quiet: true })}
          onDone={reset}
          doneText="反映しました。次のチケットへどうぞ"
        >
          取引を確定する
        </ArmButton>
        <button type="button" className="btn btn-ghost" onClick={reset}>
          入力を消す
        </button>
      </div>
    </Card>
  );
}

function ConsumeForm({ restricted }: { restricted: boolean }) {
  const { view, send } = useAdmin();
  const nameOf = useNameOf();
  const [a, setA] = useState("");
  const [q, setQ] = useState<Qty>({});
  const [note, setNote] = useState("");
  const [exception, setException] = useState(false);
  const ua = view.users.find((u) => u.id === a);
  const items = toItems(q);
  const over = items.some((it) => it.count > (view.medals.holdings[a]?.[it.owner] ?? 0));
  const error = !ua ? "対象者を選んでください" : items.length === 0 ? "消費する枚数を入れてください" : over ? "保有枚数を超えています" : restricted && !exception ? "今は受け付けていません（例外として反映する場合はチェック）" : null;
  const res = ua ? after(view, ua.id, items, []) : null;
  return (
    <Card tone="focus" title="メダル消費（消費したメダルはなくなり、得点の対象外になります）">
      <div className="grid2">
        <div className="stack">
          <Field label="対象者">
            <UserPicker users={view.users} value={a} onChange={(id) => (setA(id), setQ({}))} autoFocus />
          </Field>
          {ua && <Holdings user={ua} qty={q} onQty={setQ} title={`${ua.name} が消費するメダル`} />}
        </div>
        <div className="stack">
          {ua && items.length > 0 && res && (
            <div className="trade-preview">
              <b>消費の内容</b>
              <p>
                {ua.name}：{items.map((it) => `${nameOf(it.owner)}名義×${it.count}`).join("・")}
              </p>
              <p>
                有効 {ua.validMedalCount} → <b>{res.valid}</b> 枚・無効 {ua.invalidMedalCount} → <b>{res.invalid}</b> 枚
              </p>
            </div>
          )}
          <Field label="メモ（アイテム名など）">
            <input className="input" value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} placeholder="例：公式グッズ" />
          </Field>
          {restricted && (
            <label className="check check-danger">
              <input type="checkbox" checked={exception} onChange={(e) => setException(e.target.checked)} />
              例外として反映する（運営の判断）
            </label>
          )}
          <ArmButton
            variant="primary"
            size="lg"
            reason={error}
            confirm="この内容でメダルを消費します"
            confirmLabel="消費を確定する"
            run={() => send({ type: "medal/consume", holder: a, items, note, exception }, { quiet: true })}
            onDone={() => (setA(""), setQ({}), setNote(""), setException(false))}
            doneText="反映しました"
          >
            消費を確定する
          </ArmButton>
        </div>
      </div>
    </Card>
  );
}

function TradeHistory() {
  const { view, send } = useAdmin();
  const nameOf = useNameOf();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const k = q.trim();
    const all = [...view.medals.trades].reverse();
    return (k ? all.filter((t) => describe(t, nameOf).includes(k) || t.note.includes(k) || String(t.id) === k) : all).slice(0, 100);
  }, [view.medals.trades, q, nameOf]);
  return (
    <Card title={`取引・消費の履歴（${view.medals.trades.length} 件）`} actions={<input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="名前・メモ・番号で検索" aria-label="履歴の検索" />}>
      {list.length === 0 ? (
        <p className="muted">まだ記録はありません</p>
      ) : (
        <div className="table-wrap">
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>時刻</th>
                <th>種類</th>
                <th>内容</th>
                <th>メモ</th>
                <th>操作者</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id} className={t.revertedBy !== null ? "is-out" : ""}>
                  <td className="num">{t.id}</td>
                  <td className="nowrap">{new Date(t.at).toLocaleTimeString()}</td>
                  <td className="nowrap">
                    {t.revertOf !== null ? <Badge tone="muted">取り消し（#{t.revertOf}）</Badge> : t.kind === "trade" ? <Badge tone="info">取引</Badge> : <Badge tone="navy">消費</Badge>}
                    {t.exception && <Badge tone="danger">例外</Badge>}
                  </td>
                  <td>{describe(t, nameOf)}</td>
                  <td>{t.note}</td>
                  <td>{t.operator ?? "-"}</td>
                  <td className="nowrap">
                    {t.revertOf === null && t.revertedBy === null && (
                      <ArmButton size="sm" variant="ghost" confirm={<>#{t.id} を取り消し、メダルを元に戻します</>} confirmLabel="取り消す" run={() => send({ type: "medal/revertTrade", id: t.id }, { quiet: true })}>
                        取り消す
                      </ArmButton>
                    )}
                    {t.revertedBy !== null && <span className="muted small">#{t.revertedBy} で取り消し済み</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function describe(t: MedalTradeRecord, nameOf: (id: string | null) => string): string {
  const items = (xs: MedalItem[]) => xs.map((it) => `${nameOf(it.owner)}名義×${it.count}`).join("・");
  if (t.kind === "consume") return `${nameOf(t.a)}：${items(t.aGives)}を消費`;
  return [t.aGives.length ? `${nameOf(t.a)} → ${nameOf(t.b)}：${items(t.aGives)}` : "", t.bGives.length ? `${nameOf(t.b)} → ${nameOf(t.a)}：${items(t.bGives)}` : ""].filter(Boolean).join(" ／ ");
}
