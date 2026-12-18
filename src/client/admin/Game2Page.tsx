// 密輸ゲーム：チーム（南の国・北の国）の管理と対戦の記録を優先して上に置く。資金・履歴・個人の記録・設定・修正は必要なときに開く
import { useState } from "react";
import type { Command } from "../../shared/commands";
import { judgeBattle, northFirst, type Game2AmountKind, type Game2GroupNo } from "../../shared/games/game2";
import { formatYen, parseYen } from "../../shared/money";
import { ArmButton, ArmCommand, Badge, Card, ChangeList, CommandButton, Field, Fold, phaseLabel, sendAll, useAdmin, useNameOf } from "./ui";

export function Game2Page() {
  const { view } = useAdmin();
  const g = view.game2;
  return (
    <div className="page">
      <Game2Progress />
      <Game2Groups />
      {g.phase === "playing" && <BattleForm />}
      <Fold id="g2-history" title="対戦の履歴" hint={`${g.battles.total} 戦を記録`}>
        <BattleHistory />
      </Fold>
      <Fold id="g2-people" title="個人の記録（密輸役・検査役）">
        <PeopleStats />
      </Fold>
      <Fold id="g2-settings" title="ゲーム設定" hint={`全${g.battles.totalBattles}回戦・1チーム${g.teamSize || "半分ずつ"}人・初期資金 ${formatYen(g.rules.initialCash)}・上限 ${formatYen(g.rules.maxSmuggle)}`}>
        <Game2Settings />
      </Fold>
      <Fold id="g2-fix" title="修正用（例外操作）" tone="warn" hint="金額の直接修正・所持金の初期化・フェーズの変更">
        <Game2Fix />
      </Fold>
    </div>
  );
}

function Money({ v }: { v: number }) {
  return <span className="money">{formatYen(v)}</span>;
}

function Game2Progress() {
  const { view } = useAdmin();
  const g = view.game2;
  const b = g.battles;
  const done = b.counts[0] >= b.totalTurns && b.counts[1] >= b.totalTurns;
  const even = b.counts[0] === b.counts[1];
  const tie = done && g.groups[0]!.total === g.groups[1]!.total;
  let action: React.ReactNode = null;
  if (g.phase === "setup") {
    const n = g.groups.map((x) => x.members.length);
    action = (
      <ArmCommand
        variant="primary"
        size="lg"
        reason={n[0] === 0 || n[1] === 0 ? "先に南の国・北の国に振り分けてください" : null}
        confirm={
          <>
            北の国 {n[1]}人・南の国 {n[0]}人で始めます（全{b.totalBattles}回戦）。進行中はメダル取引を受け付けません{n[0] !== n[1] && <b className="danger-text">（人数が違います）</b>}
          </>
        }
        confirmLabel="開始する"
        command={{ type: "game2/setPhase", phase: "playing" }}
        doneText="開始しました"
      >
        密輸ゲームを開始
      </ArmCommand>
    );
  } else if (g.phase === "playing" && done) {
    action = (
      <span className="row">
        {tie && <span className="note note-warn">最終資金が同点です。延長戦を行ってください</span>}
        <ArmCommand variant={tie ? "primary" : "default"} size="lg" confirm="延長戦を追加します（各チーム1回ずつ・全体で2回戦増える）" confirmLabel="延長戦を追加" command={{ type: "game2/addOvertime" }}>
          延長戦を追加
        </ArmCommand>
        {!tie &&
          northFirst(g.groups).map((gr) => (
            <ArmCommand
              key={gr.no}
              variant={g.leader === gr.no ? "primary" : "default"}
              size="lg"
              reason={!even ? "両チームの対戦回数がそろっていません" : null}
              confirm={
                <>
                  {gr.name}の勝利を確定します。相手の国の勝ち残り {g.groups[1 - gr.no]!.members.length} 人は敗退になります
                </>
              }
              confirmLabel="勝利を確定"
              command={{ type: "game2/settle", winner: gr.no }}
            >
              {gr.name}の勝利を確定{g.leader === gr.no ? "（最終資金が多い）" : ""}
            </ArmCommand>
          ))}
      </span>
    );
  }
  return (
    <Card
      tone="focus"
      title={
        <>
          進行　<Badge tone="navy">{g.phase === "setup" ? `全${b.totalBattles}回戦` : done ? `全${b.totalBattles}回戦 終了` : `第${b.nextBattle}回戦 / 全${b.totalBattles}回戦`}</Badge>{" "}
          <Badge tone={g.phase === "playing" ? "ok" : "info"}>{phaseLabel(g.phase)}</Badge>
          {b.overtime > 0 && <Badge tone="warn">延長 {b.overtime}</Badge>}
          {g.winner !== null && <Badge tone="ok">{g.groups[g.winner]!.name}の勝利</Badge>}
        </>
      }
    >
      <div className="table-wrap">
        <table className="tbl money-table">
          <thead>
            <tr>
              <th>チーム</th>
              <th className="num">人数</th>
              <th className="num">密輸の回数</th>
              <th className="num">所持金</th>
              <th className="num">密輸済み資金</th>
              <th className="num">合計（最終資金）</th>
            </tr>
          </thead>
          <tbody>
            {northFirst(g.groups).map((gr) => (
              <tr key={gr.no} className={g.leader === gr.no ? "is-lead" : ""}>
                <td>
                  <b>{gr.name}</b> {g.leader === gr.no && <Badge tone="ok">リード</Badge>}
                </td>
                <td className="num">{gr.members.length}</td>
                <td className="num">
                  {b.counts[gr.no]} / {b.totalTurns}
                </td>
                <td className="num">
                  <Money v={gr.cash} />
                </td>
                <td className="num">
                  <Money v={gr.smuggled} />
                </td>
                <td className="num">
                  <b>
                    <Money v={gr.total} />
                  </b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">勝敗は「所持金＋密輸済み資金」の合計で比べます。同点のときは延長戦を行います。</p>
      {action && <div className="primary-action">{action}</div>}
    </Card>
  );
}

/** 南の国・北の国のメンバー（移動・外す）。敗退者は通常は出さない */
function Game2Groups() {
  const { view } = useAdmin();
  const g = view.game2;
  const nameOf = useNameOf();
  const inactive = new Set(g.inactiveMembers);
  const users = view.users;
  const [a, b] = g.groups.map((x) => x.members.length);
  const mismatch = a !== b || (g.teamSize > 0 && (a !== g.teamSize || b !== g.teamSize));
  return (
    <Card
      title={
        <>
          チーム管理
          <Badge tone={mismatch ? "warn" : "ok"}>
            北の国 {b}人 ・ 南の国 {a}人{g.teamSize ? `（目安 ${g.teamSize}人ずつ）` : ""}
          </Badge>
        </>
      }
      actions={
        g.phase === "setup" && (
          <ArmCommand size="sm" confirm="勝ち残りで在室している人を、北の国・南の国に半分ずつ振り分け直します（今の振り分けは消えます）" confirmLabel="振り分ける" command={{ type: "game2/autoAssign" }}>
            自動で振り分け
          </ArmCommand>
        )
      }
    >
      {mismatch && <p className="note note-warn">チームの人数がそろっていません。名前の横の「→」で移動して調整してください。</p>}
      <div className="grid2">
        {northFirst(g.groups).map((gr) => (
          <div key={gr.no} className="group-col">
            <div className="group-col-head">
              <b>{gr.name}</b>
              <span className="muted">{gr.members.length} 人</span>
            </div>
            <ul className="member-list">
              {gr.members.map((m) => (
                <li key={m.id} className={inactive.has(m.id) ? "is-out" : ""}>
                  <span className="name">{m.name}</span>
                  {inactive.has(m.id) && <Badge tone="warn">{users.find((u) => u.id === m.id)?.left ? "退室" : "敗退"}</Badge>}
                  {/* 敗退・退室した人は対戦に出ないので、移動・外すのボタンは出さない */}
                  {!inactive.has(m.id) && (
                    <>
                  <CommandButton size="sm" command={{ type: "game2/assign", userId: m.id, group: (1 - gr.no) as Game2GroupNo }} doneText="">
                    {gr.no === 1 ? "南の国へ →" : "← 北の国へ"}
                  </CommandButton>
                  <ArmCommand size="sm" variant="ghost" confirm={<>{m.name} を{gr.name}から外します</>} confirmLabel="外す" command={{ type: "game2/assign", userId: m.id, group: null }}>
                    外す
                  </ArmCommand>
                    </>
                  )}
                </li>
              ))}
              {gr.members.length === 0 && <li className="muted">まだ誰もいません</li>}
            </ul>
          </div>
        ))}
      </div>
      {g.unassigned.length > 0 && (
        <div className="unassigned">
          <b>どちらにも入っていない勝ち残り（{g.unassigned.length} 人）</b>
          <ul className="assign-list">
            {g.unassigned.map((id) => (
              <li key={id}>
                <span>{nameOf(id)}</span>
                <CommandButton size="sm" command={{ type: "game2/assign", userId: id, group: 1 }} doneText="">
                  北の国へ
                </CommandButton>
                <CommandButton size="sm" command={{ type: "game2/assign", userId: id, group: 0 }} doneText="">
                  南の国へ
                </CommandButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

const emptyBattle = { smuggler: "", inspector: "", trunk: "", decision: "pass" as "pass" | "doubt", declared: "" };

/** 1回の対戦の記録（入力 → 判定の確認 → 記録） */
function BattleForm() {
  const { view, send } = useAdmin();
  const g = view.game2;
  const b = g.battles;
  // 次に密輸するのは回数の少ない国（同じなら北の国。運営が選び直せる）
  const nextAttacker: Game2GroupNo = b.counts[0] < b.counts[1] ? 0 : 1;
  const [attacker, setAttacker] = useState<Game2GroupNo>(nextAttacker);
  const [f, setF] = useState(emptyBattle);
  const att = attacker;
  const ins = (1 - att) as Game2GroupNo;
  const trunk = f.trunk.trim() === "" ? null : parseYen(f.trunk);
  const declared = f.decision === "doubt" ? parseYen(f.declared) : 0;
  const error =
    b.counts[att] >= b.totalTurns
      ? `${g.groups[att]!.name}は設定した回数（${b.totalTurns}回）ぶん密輸しました`
      : trunk === null
        ? "トランクの中身を入力してください（空なら 0）"
        : trunk > g.rules.maxSmuggle
          ? `トランクの上限は ${formatYen(g.rules.maxSmuggle)} です`
          : f.decision === "doubt" && !(declared && declared > 0)
            ? "ダウトの宣言額を入力してください"
            : null;
  const j = !error && trunk !== null ? judgeBattle(trunk, f.decision, declared ?? 0, g.rules.penaltyRate) : null;
  const A = g.groups[att]!;
  const I = g.groups[ins]!;
  const after = j
    ? (() => {
        const a = { cash: A.cash, smuggled: A.smuggled };
        const i = { cash: I.cash, smuggled: I.smuggled };
        if (j.result === "smuggled") {
          i.cash -= j.amount;
          a.smuggled += j.amount;
        }
        if (j.result === "caught") {
          a.cash -= j.amount;
          i.cash += j.amount;
        }
        if (j.penalty > 0) {
          i.cash -= j.penalty;
          a[g.rules.penaltyTo] += j.penalty;
        }
        return { a, i };
      })()
    : null;
  const resultText = j ? { smuggled: "密輸成功", caught: "検査成功（没収）", empty: "空のトランクでパス（お金は動かない）", falseDoubt: "空のトランクにダウト（検査側が支払い）" }[j.result] : "";
  const members = (no: Game2GroupNo) => g.groups[no]!.members;
  return (
    <Card tone="focus" title={<>対戦の記録　<Badge tone="navy">第{b.nextBattle}回戦 / 全{b.totalBattles}回戦</Badge></>}>
      <div className="form-grid">
        <Field label="密輸する側">
          <div className="seg">
            {northFirst(g.groups).map((gr) => (
              <button key={gr.no} type="button" className={`seg-item ${attacker === gr.no ? "is-selected" : ""}`} onClick={() => (setAttacker(gr.no), setF({ ...f, smuggler: "", inspector: "" }))}>
                {gr.name}（{b.counts[gr.no]}回目まで済）
              </button>
            ))}
          </div>
        </Field>
        <Field label={`密輸役（${A.name}）`}>
          <select className="select" value={f.smuggler} onChange={(e) => setF({ ...f, smuggler: e.target.value })}>
            <option value="">（記録しない）</option>
            {members(att).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`検査役（${I.name}）`}>
          <select className="select" value={f.inspector} onChange={(e) => setF({ ...f, inspector: e.target.value })}>
            <option value="">（記録しない）</option>
            {members(ins).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="トランクの中身" hint={`上限 ${formatYen(g.rules.maxSmuggle)}・例：8億5000万 / 空なら 0`}>
          <input className="input" value={f.trunk} onChange={(e) => setF({ ...f, trunk: e.target.value })} placeholder="例：8億5000万" />
        </Field>
        <Field label="検査役の判断">
          <div className="seg">
            <button type="button" className={`seg-item ${f.decision === "pass" ? "is-selected" : ""}`} onClick={() => setF({ ...f, decision: "pass" })}>
              パス
            </button>
            <button type="button" className={`seg-item ${f.decision === "doubt" ? "is-selected" : ""}`} onClick={() => setF({ ...f, decision: "doubt" })}>
              ダウト
            </button>
          </div>
        </Field>
        {f.decision === "doubt" && (
          <Field label="ダウトの宣言額">
            <input className="input" value={f.declared} onChange={(e) => setF({ ...f, declared: e.target.value })} placeholder="例：9億" />
          </Field>
        )}
      </div>
      {j && after && (
        <div className="judge">
          <div className="judge-result">
            判定：<b>{resultText}</b>
            {j.amount > 0 && <> ・ <Money v={j.amount} /></>}
            {j.penalty > 0 && <> ・ 検査側の支払い <Money v={j.penalty} /></>}
          </div>
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th></th>
                <th className="num">所持金</th>
                <th className="num">密輸済み資金</th>
                <th className="num">合計</th>
              </tr>
            </thead>
            <tbody>
              {[
                [A, after.a],
                [I, after.i],
              ].map(([gr, x]) => {
                const grp = gr as typeof A;
                const v = x as { cash: number; smuggled: number };
                return (
                  <tr key={grp.no}>
                    <td>
                      <b>{grp.name}</b>
                    </td>
                    <td className="num">
                      <Money v={grp.cash} /> → <b><Money v={v.cash} /></b>
                    </td>
                    <td className="num">
                      <Money v={grp.smuggled} /> → <b><Money v={v.smuggled} /></b>
                    </td>
                    <td className="num">
                      <b>
                        <Money v={v.cash + v.smuggled} />
                      </b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="row">
        <ActionRecord
          error={error}
          command={() => ({ type: "game2/recordBattle", battle: { attacker: att, smuggler: f.smuggler || null, inspector: f.inspector || null, trunk: trunk ?? 0, decision: f.decision, declared: declared ?? 0 } })}
          onDone={() => {
            setF(emptyBattle);
            setAttacker(((b.counts[att] + 1 > b.counts[ins] ? ins : att) as Game2GroupNo));
          }}
          send={send}
          label={`第${b.nextBattle}回戦の結果を記録`}
        />
        <span className="muted small">記録すると参加者・中継画面に反映されます。間違えたときは上の「取り消す」で戻せます。</span>
      </div>
    </Card>
  );
}

function ActionRecord(props: { error: string | null; command: () => Command; onDone: () => void; send: ReturnType<typeof useAdmin>["send"]; label: string }) {
  return (
    <ArmButton variant="primary" size="lg" reason={props.error} confirm="この判定で記録します" confirmLabel="記録する" run={() => props.send(props.command(), { quiet: true })} onDone={props.onDone} doneText="記録しました">
      {props.label}
    </ArmButton>
  );
}

function BattleHistory() {
  const { view } = useAdmin();
  const g = view.game2;
  const name = (no: number) => g.groups[no]?.name ?? "";
  const RESULT: Record<string, string> = { smuggled: "密輸成功", caught: "検査成功", empty: "空でパス", falseDoubt: "空にダウト" };
  if (g.battles.recent.length === 0) return <p className="muted">まだ対戦はありません</p>;
  return (
    <div className="table-wrap">
      <table className="tbl tbl-compact">
        <thead>
          <tr>
            <th className="num">回戦</th>
            <th>密輸した側</th>
            <th>密輸役</th>
            <th>検査役</th>
            <th>判断</th>
            <th>結果</th>
            <th className="num">金額</th>
            <th className="num">支払い</th>
          </tr>
        </thead>
        <tbody>
          {g.battles.recent.map((r) => (
            <tr key={r.no}>
              <td className="num">第{r.no}回戦</td>
              <td>
                {name(r.attacker)}（{r.turn}回目）
              </td>
              <td>{r.smugglerName ?? "-"}</td>
              <td>{r.inspectorName ?? "-"}</td>
              <td>{r.decision === "doubt" ? <>ダウト <Money v={r.declared ?? 0} /></> : "パス"}</td>
              <td>{RESULT[r.result]}</td>
              <td className="num">{r.amount ? <Money v={r.amount} /> : "-"}</td>
              <td className="num">{r.penalty ? <Money v={r.penalty} /> : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PeopleStats() {
  const { view } = useAdmin();
  const g = view.game2;
  return (
    <div className="table-wrap">
      <table className="tbl tbl-compact">
        <thead>
          <tr>
            <th>名前</th>
            <th>国</th>
            <th className="num">密輸役（成功 / 回数）</th>
            <th className="num">密輸した額</th>
            <th className="num">没収された額</th>
            <th className="num">検査役（成功 / 回数）</th>
            <th className="num">没収した額</th>
            <th className="num">支払った額</th>
          </tr>
        </thead>
        <tbody>
          {g.people.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.group === null ? "-" : g.groups[p.group]?.name}</td>
              <td className="num">
                {p.smuggleSuccess} / {p.smuggleCount}
              </td>
              <td className="num">
                <Money v={p.smuggledAmount} />
              </td>
              <td className="num">
                <Money v={p.lostAmount} />
              </td>
              <td className="num">
                {p.inspectSuccess} / {p.inspectCount}
              </td>
              <td className="num">
                <Money v={p.gainedAmount} />
              </td>
              <td className="num">
                <Money v={p.penaltyPaid} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Game2Settings() {
  const { view, send } = useAdmin();
  const g = view.game2;
  const init = () => ({
    battles: String(g.battles.totalTurns * 2),
    teamSize: String(g.teamSize),
    initialCash: formatYen(g.rules.initialCash),
    maxSmuggle: formatYen(g.rules.maxSmuggle),
    penaltyRate: String(g.rules.penaltyRate),
    penaltyTo: g.rules.penaltyTo,
  });
  const [f, setF] = useState(init);
  const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : null);
  const cash = parseYen(f.initialCash);
  const max = parseYen(f.maxSmuggle);
  const battles = num(f.battles);
  const changes: { label: string; from: string; to: string; cmd: Command }[] = [];
  if (battles !== null && battles !== g.battles.totalTurns * 2)
    changes.push({ label: "回戦数", from: `全${g.battles.totalTurns * 2}回戦`, to: `全${battles}回戦（各チーム${battles / 2}回）`, cmd: { type: "game2/setTotalTurns", count: battles / 2 } });
  if (num(f.teamSize) !== null && num(f.teamSize) !== g.teamSize) changes.push({ label: "1チームの人数", from: `${g.teamSize}人`, to: `${f.teamSize}人`, cmd: { type: "game2/setTeamSize", count: num(f.teamSize)! } });
  const rules = { initialCash: cash ?? 0, maxSmuggle: max ?? 0, penaltyRate: Number(f.penaltyRate), penaltyTo: f.penaltyTo };
  const rulesChanged = rules.initialCash !== g.rules.initialCash || rules.maxSmuggle !== g.rules.maxSmuggle || rules.penaltyRate !== g.rules.penaltyRate || rules.penaltyTo !== g.rules.penaltyTo;
  if (rulesChanged)
    changes.push({
      label: "資金のルール",
      from: `${formatYen(g.rules.initialCash)}・上限${formatYen(g.rules.maxSmuggle)}・${g.rules.penaltyRate}％`,
      to: `${formatYen(rules.initialCash)}・上限${formatYen(rules.maxSmuggle)}・${rules.penaltyRate}％`,
      cmd: { type: "game2/setRules", rules },
    });
  const invalid = cash === null || max === null || battles === null || battles % 2 !== 0 || battles < 2 || num(f.teamSize) === null || !(Number(f.penaltyRate) >= 0);
  const started = g.phase !== "setup";
  return (
    <div className="settings">
      {started && <p className="note note-warn">開始後の変更です。変更は次の回戦から適用し、記録済みの対戦は再計算しません。</p>}
      <div className="form-grid">
        <Field label="回戦数（全体）" hint="基本 全24回戦（南北それぞれ12回）。偶数">
          <input className="input input-num" inputMode="numeric" value={f.battles} onChange={(e) => setF({ ...f, battles: e.target.value })} />
        </Field>
        <Field label="1チームの人数（目安）" hint="基本 24人（0 は半分ずつ）">
          <input className="input input-num" inputMode="numeric" value={f.teamSize} onChange={(e) => setF({ ...f, teamSize: e.target.value })} />
        </Field>
        <Field label="初期資金（各チーム）" hint="基本 100億">
          <input className="input" value={f.initialCash} onChange={(e) => setF({ ...f, initialCash: e.target.value })} />
        </Field>
        <Field label="1回のトランクの上限" hint="基本 10億">
          <input className="input" value={f.maxSmuggle} onChange={(e) => setF({ ...f, maxSmuggle: e.target.value })} />
        </Field>
        <Field label="ダウトが外れたときの支払い（宣言額の％）" hint="原作 50％">
          <input className="input input-num" inputMode="numeric" value={f.penaltyRate} onChange={(e) => setF({ ...f, penaltyRate: e.target.value })} />
        </Field>
        <Field label="支払いの入れ先">
          <select className="select" value={f.penaltyTo} onChange={(e) => setF({ ...f, penaltyTo: e.target.value as "smuggled" | "cash" })}>
            <option value="smuggled">密輸した側の密輸済み資金</option>
            <option value="cash">密輸した側の所持金</option>
          </select>
        </Field>
      </div>
      <ChangeList items={changes} />
      <div className="row">
        <ArmButton
          variant="primary"
          disabled={changes.length === 0}
          reason={invalid ? "回戦数（偶数）・人数・金額を確認してください" : null}
          confirm={<>{changes.length} 件の設定を反映します</>}
          confirmLabel="設定を反映する"
          run={() => sendAll(send, changes.map((c) => c.cmd))}
        >
          設定を反映する
        </ArmButton>
        <button type="button" className="btn btn-ghost" onClick={() => setF(init())}>
          入力を元に戻す
        </button>
      </div>
    </div>
  );
}

function Game2Fix() {
  const { view, send } = useAdmin();
  const g = view.game2;
  const [group, setGroup] = useState<Game2GroupNo>(0);
  const [kind, setKind] = useState<Game2AmountKind>("cash");
  const [amount, setAmount] = useState("");
  const v = parseYen(amount);
  const cur = g.groups[group]![kind];
  return (
    <div className="fix">
      <div className="row">
        <span>金額を直接修正：</span>
        <select className="select select-sm" value={group} onChange={(e) => setGroup(Number(e.target.value) as Game2GroupNo)}>
          {northFirst(g.groups).map((gr) => (
            <option key={gr.no} value={gr.no}>
              {gr.name}
            </option>
          ))}
        </select>
        <select className="select select-sm" value={kind} onChange={(e) => setKind(e.target.value as Game2AmountKind)}>
          <option value="cash">所持金</option>
          <option value="smuggled">密輸済み資金</option>
        </select>
        <input className="input" value={amount} placeholder={formatYen(cur)} onChange={(e) => setAmount(e.target.value)} />
        <ArmButton
          disabled={v === null}
          confirm={
            <>
              {g.groups[group]!.name}の{kind === "cash" ? "所持金" : "密輸済み資金"}を {formatYen(cur)} → {v !== null ? formatYen(v) : ""} にします
            </>
          }
          confirmLabel="修正する"
          run={() => send({ type: "game2/setAmount", group, kind, amount: v! }, { quiet: true })}
        >
          修正
        </ArmButton>
      </div>
      <div className="row">
        <ArmCommand variant="danger" confirm={<>両チームの所持金を {formatYen(g.rules.initialCash)} にし、密輸済み資金と対戦の記録を消します</>} confirmLabel="初期化する" command={{ type: "game2/resetCash" }}>
          所持金を初期資金に戻す（対戦の記録も消す）
        </ArmCommand>
      </div>
      <div className="row">
        <span>フェーズを直接変更（今：{phaseLabel(g.phase)}）：</span>
        {(["setup", "playing", "finished"] as const).map((p) => (
          <ArmCommand key={p} size="sm" disabled={g.phase === p} confirm={<>フェーズだけを「{phaseLabel(p)}」に変えます{p !== "finished" ? "（勝利の確定は取り消されます。敗退は戻りません）" : ""}</>} confirmLabel="変更する" command={{ type: "game2/setPhase", phase: p }}>
            {phaseLabel(p)}
          </ArmCommand>
        ))}
      </div>
    </div>
  );
}
