// 英雄ゲーム：3教室の概要と進行操作を上に、教室ごとの詳細・設定・移動・例外操作は必要なときに開く
import { useEffect, useMemo, useState } from "react";
import { GAME1_DEFAULT_BALLOTS, type Game1AdminRoom, type Game1RoomNo, type Game1TieMode, type Game1TransferScope, type Game1UnusedMode } from "../../shared/games/game1";
import type { Command } from "../../shared/commands";
import { ActionButton, ArmButton, ArmCommand, Badge, Card, ChangeList, CommandButton, Field, Fold, Stat, UserPicker, phaseLabel, sendAll, useAdmin, useNameOf } from "./ui";

export function Game1Page() {
  const { view } = useAdmin();
  const g = view.game1;
  const [room, setRoom] = useState<Game1RoomNo>(0);
  return (
    <div className="page">
      <Game1Progress />
      <div className="grid3">
        {g.rooms.map((r) => (
          <RoomSummary key={r.no} room={r} selected={room === r.no} onSelect={() => setRoom(r.no)} />
        ))}
      </div>
      <Game1Winners />
      <RoomDetail room={g.rooms[room]!} rooms={g.rooms} onRoom={setRoom} />
      <Fold id="g1-settings" title="ゲーム設定" hint={`${g.totalTurns}回戦・各チーム${g.winnersPerRoom}人・${g.unusedMode === "carry" ? "繰り越し" : "消滅"}・同票は${g.tieMode === "runoff" ? "決選投票" : "運営が選ぶ"}`}>
        <Game1Settings />
      </Fold>
      <Fold id="g1-assign" title="参加者の振り分け" hint={`チームに ${g.assignedCount} 人${g.unassigned.length ? `・未所属の勝ち残り ${g.unassigned.length} 人` : ""}`}>
        <Game1Assign />
      </Fold>
      <Fold id="g1-transfer" title="投票権・累計得票の移動" hint="途中退室などの例外対応にも使います">
        <Game1Transfer />
      </Fold>
      <Fold id="g1-fix" title="修正用（例外操作）" tone="warn" hint="フェーズの直接変更・累計得票の直接編集">
        <Game1Fix />
      </Fold>
    </div>
  );
}

/** 進行状況と、今の段階で行う操作 */
function Game1Progress() {
  const { view } = useAdmin();
  const g = view.game1;
  const voted = g.rooms.reduce((a, r) => a + r.members.filter((m) => m.voted).length, 0);
  const voters = g.rooms.reduce((a, r) => a + (g.runoffTargets ? (r.members.some((m) => g.runoffTargets!.includes(m.id)) ? r.members.length : 0) : r.members.length), 0);
  // 同票の確認は、全回戦が終わった後（または決選投票の後）だけ出す
  const ties = g.phase === "result" && g.turn >= g.totalTurns ? g.rooms.filter((r) => r.tiedAtBoundary.length > 0) : [];
  const winnersTotal = g.winnersPerRoom * g.rooms.filter((r) => r.members.length > 0).length;
  const runoff = !!g.runoffTargets;
  const notReady = g.assignedCount === 0 ? "先に参加者を3チームに振り分けてください" : g.totalTurns <= 0 ? "回戦数を設定してください" : null;
  let action: React.ReactNode = null;
  if (g.phase === "setup") {
    action = (
      <ArmCommand variant="primary" size="lg" reason={notReady} confirm={<>ターン1の投票を始めます（3チーム・{g.assignedCount} 人）</>} confirmLabel="投票を開始" command={{ type: "game1/startTurn" }} doneText="投票を開始しました">
        ターン1の投票を開始
      </ArmCommand>
    );
  } else if (g.phase === "voting") {
    action = (
      <ArmCommand
        variant="primary"
        size="lg"
        confirm={<>{runoff ? "決選投票" : `ターン${g.turn}`}の投票を締め切ります（投票済み {voted} / {voters} 人）。未投票の票は{runoff ? "使われません" : g.unusedMode === "carry" ? "次の回戦に繰り越します" : "消滅します"}</>}
        confirmLabel="締め切る"
        command={{ type: "game1/close" }}
        doneText="締め切りました"
      >
        投票を締め切る（{voted} / {voters} 人が投票）
      </ArmCommand>
    );
  } else if (g.phase === "result") {
    const more = g.turn < g.totalTurns;
    action = (
      <span className="row">
        {more && (
          <ArmCommand variant="primary" size="lg" confirm={<>ターン{g.turn + 1}の投票を始めます（直前の結果は参加者・中継画面に公開済み）</>} confirmLabel="投票を開始" command={{ type: "game1/startTurn" }} doneText="投票を開始しました">
            ターン{g.turn + 1}の投票を開始
          </ArmCommand>
        )}
        {!more && ties.length > 0 && g.tieMode === "runoff" && (
          <ArmCommand variant="primary" size="lg" confirm={<>勝ち残りの境界で同票の {ties.reduce((a, r) => a + r.tiedAtBoundary.length, 0)} 人を対象に、決選投票を始めます</>} confirmLabel="決選投票を開始" command={{ type: "game1/startRunoff" }}>
            決選投票を開始
          </ArmCommand>
        )}
        {!more && <span className="muted">全 {g.totalTurns} 回戦が終わりました。下の「勝ち残りの確定」で勝者を確定してください</span>}
      </span>
    );
  }
  return (
    <Card tone="focus" title={<>進行　<Badge tone="navy">{runoff ? `決選投票（${g.runoffCount}回目）` : `ターン ${g.turn} / ${g.totalTurns}`}</Badge> <Badge tone={g.phase === "voting" ? "ok" : "info"}>{g.phase === "finished" ? (g.announced ? "勝者発表済み" : "勝者確定・未発表") : phaseLabel(g.phase)}</Badge></>}>
      <div className="stats">
        <Stat label="投票済み" value={g.phase === "voting" ? `${voted} / ${voters}` : "-"} sub={g.phase === "voting" ? "人（締切は運営が操作）" : "投票中のみ"} />
        <Stat label="チームの人数" value={`${g.assignedCount} 人`} sub={g.assignedCount % 2 === 0 ? "偶数" : "奇数"} tone={g.unassigned.length ? "warn" : "plain"} />
        <Stat label="勝ち残り（予定）" value={`${winnersTotal} 人`} sub={`各チーム ${g.winnersPerRoom} 人・${winnersTotal % 2 === 0 ? "偶数" : "奇数"}`} tone={winnersTotal % 2 ? "warn" : "plain"} />
        <Stat label="使わなかった票" value={g.unusedMode === "carry" ? "繰り越し" : "消滅"} sub={`同票：${g.tieMode === "runoff" ? "決選投票" : "運営が選ぶ"}`} />
      </div>
      <div className="primary-action">{action}</div>
      {ties.length > 0 && g.phase !== "voting" && (
        <p className="note note-warn">
          勝ち残りの境界で同票：{ties.map((r) => `${r.name}（${r.tiedAtBoundary.length}人で残り${r.tiedSeats}枠）`).join("・")}
          {g.tieMode === "runoff" ? "。全回戦の後に決選投票を行います" : "。勝ち残りの確定で、運営が選んでください"}
        </p>
      )}
    </Card>
  );
}

function RoomSummary({ room, selected, onSelect }: { room: Game1AdminRoom; selected: boolean; onSelect: () => void }) {
  const { view } = useAdmin();
  const g = view.game1;
  const voted = room.members.filter((m) => m.voted).length;
  const top = room.members.slice(0, 5);
  return (
    <button type="button" className={`room-card ${selected ? "is-selected" : ""}`} onClick={onSelect} aria-pressed={selected}>
      <div className="room-card-head">
        <b>{room.name}</b>
        <span className="muted">{room.members.length} 人</span>
      </div>
      {g.phase === "voting" && (
        <div className="meter" aria-label={`投票済み ${voted} / ${room.members.length}`}>
          <span style={{ width: `${room.members.length ? (voted / room.members.length) * 100 : 0}%` }} />
          <em>
            投票 {voted} / {room.members.length}
          </em>
        </div>
      )}
      <ol className="room-top">
        {top.map((m) => (
          <li key={m.id}>
            <span className="rank">{m.rank}</span>
            <span className="name">{m.name}</span>
            <span className="num">{m.total}</span>
          </li>
        ))}
        {room.members.length === 0 && <li className="muted">まだ誰もいません</li>}
      </ol>
      {g.phase === "result" && g.turn >= g.totalTurns && room.tiedAtBoundary.length > 0 && <Badge tone="warn">境界で同票 {room.tiedAtBoundary.length} 人</Badge>}
      <span className="room-card-more">{selected ? "下に詳細を表示中" : "詳細を表示"}</span>
    </button>
  );
}

/** 教室ごとの詳細（順位・票数・状態）。横幅に収まる列だけにする */
function RoomDetail({ room, rooms, onRoom }: { room: Game1AdminRoom; rooms: Game1AdminRoom[]; onRoom: (no: Game1RoomNo) => void }) {
  const { view, send } = useAdmin();
  const g = view.game1;
  const winners = new Set(g.winners);
  const boundary = g.winnersPerRoom;
  return (
    <Card
      title={
        <span className="room-tabs">
          {rooms.map((r) => (
            <button key={r.no} type="button" className={`room-tab ${r.no === room.no ? "is-current" : ""}`} onClick={() => onRoom(r.no)}>
              {r.name}
              <span className="room-tab-count">{r.members.length}</span>
            </button>
          ))}
        </span>
      }
    >
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th className="num">順位</th>
              <th>名前</th>
              <th>状態</th>
              <th className="num">票（使用 / 持ち票）</th>
              <th className="num">今回の得票</th>
              <th className="num">前回</th>
              <th className="num">累計</th>
              {g.runoffCount > 0 && <th className="num">決選</th>}
              <th>チームの移動</th>
            </tr>
          </thead>
          <tbody>
            {room.members.map((m, i) => (
              <tr key={m.id} className={`${m.eliminated ? "is-out" : ""} ${i === boundary - 1 ? "is-boundary" : ""} ${g.phase === "result" && g.turn >= g.totalTurns && room.tiedAtBoundary.includes(m.id) ? "is-tied" : ""}`}>
                <td className="num">{m.rank}</td>
                <td>
                  <b>{m.name}</b>
                  {winners.has(m.id) && <Badge tone="ok">勝者</Badge>}
                </td>
                <td>
                  {g.phase === "voting" ? m.voted ? <Badge tone="ok">投票済み</Badge> : <Badge tone="muted">未投票</Badge> : null}
                  {m.left && <Badge tone="warn">退室</Badge>}
                  {m.eliminated && <Badge tone="muted">敗退</Badge>}
                </td>
                <td className="num">
                  {m.used} / {m.ballots}
                  {(m.carried !== 0 || m.turnBonus !== 0 || m.baseBallots !== GAME1_DEFAULT_BALLOTS) && (
                    <span className="muted small" title="基本＋繰り越し＋この回戦だけの譲渡">
                      {" "}
                      （{m.baseBallots}
                      {m.carried ? `+繰${m.carried}` : ""}
                      {m.turnBonus ? `${m.turnBonus > 0 ? "+" : ""}${m.turnBonus}` : ""}）
                    </span>
                  )}
                </td>
                <td className="num">{g.phase === "voting" ? m.currentReceived : "-"}</td>
                <td className="num">{m.lastTurn}</td>
                <td className="num">
                  <b>{m.total}</b>
                </td>
                {g.runoffCount > 0 && <td className="num">{m.runoffVotes || "-"}</td>}
                <td>
                  <select
                    className="select select-sm"
                    value={room.no}
                    aria-label={`${m.name}のチーム`}
                    onChange={(e) => void send({ type: "game1/assign", userId: m.id, room: e.target.value === "" ? null : (Number(e.target.value) as Game1RoomNo) })}
                  >
                    {rooms.map((r) => (
                      <option key={r.no} value={r.no}>
                        {r.name}
                      </option>
                    ))}
                    <option value="">外す</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {room.members.length === 0 && <p className="muted">このチームにはまだ誰もいません。「参加者の振り分け」から振り分けてください</p>}
      <p className="muted small">太線の下が勝ち残りの境界（各チーム {boundary} 人）。投票中の「今回の得票」は管理画面だけに表示し、参加者・中継画面には締切後に公開します。投票中にチームを移すと、その人の今回の投票は取り消されます。</p>
    </Card>
  );
}

/** 勝ち残りの確定と発表（同票のときだけ、同票の人の中から選ぶ） */
function Game1Winners() {
  const { view, send } = useAdmin();
  const g = view.game1;
  const nameOf = useNameOf();
  // 全回戦の後（決選投票の後も）の結果発表のときに出す
  const done = g.phase === "result" && g.turn >= g.totalTurns;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const ties = g.rooms.filter((r) => r.tiedAtBoundary.length > 0);
  useEffect(() => setPicked(new Set()), [ties.map((r) => r.tiedAtBoundary.join()).join("|")]);
  if (!done && g.phase !== "finished") return null;
  if (g.phase === "finished") {
    return (
      <Card tone={g.announced ? "plain" : "warn"} title={g.announced ? "勝ち残りを発表済み" : "勝ち残りを確定済み（未発表）"}>
        <p>
          勝ち残り <b>{g.winners.length}</b> 人：{g.rooms.map((r) => `${r.name} ${r.members.filter((m) => g.winners.includes(m.id)).length}人`).join("・")}
        </p>
        <div className="row">
          {!g.announced ? (
            <>
              <ArmCommand variant="primary" size="lg" confirm={<>勝ち残り {g.winners.length} 人を全員の画面に発表し、それ以外のチームの人を敗退にします</>} confirmLabel="発表する" command={{ type: "game1/announce" }} doneText="発表しました">
                勝ち残りを発表する
              </ArmCommand>
              <ArmCommand confirm="確定を取り消して結果発表の段階に戻します" confirmLabel="確定を取り消す" command={{ type: "game1/setPhase", phase: "result" }}>
                確定をやり直す
              </ArmCommand>
            </>
          ) : (
            <ArmCommand reason={g.cancelBlockedReason} confirm="発表を取り消し、発表で敗退にした人を勝ち残りに戻します" confirmLabel="発表を取り消す" command={{ type: "game1/cancelAnnounce" }}>
              発表を取り消す
            </ArmCommand>
          )}
        </div>
      </Card>
    );
  }
  const need = ties.reduce((a, r) => a + r.tiedSeats, 0);
  const winners = [...g.rooms.flatMap((r) => r.suggestedWinners), ...picked];
  const pickOk = ties.every((r) => r.tiedAtBoundary.filter((id) => picked.has(id)).length === r.tiedSeats);
  return (
    <Card tone="focus" title="勝ち残りの確定">
      <p>
        得票の多い順に各チーム {g.winnersPerRoom} 人を自動で選んでいます（候補 {g.rooms.reduce((a, r) => a + r.suggestedWinners.length, 0)} 人）。
        {ties.length > 0 && (g.tieMode === "runoff" ? "境界で同票の人がいます。上の「決選投票を開始」で決めるか、ここで運営が選んでください。" : "境界で同票の人がいます。運営が選んでください。")}
      </p>
      {ties.map((r) => (
        <div key={r.no} className="tie-pick">
          <b>
            {r.name}：同票 {r.tiedAtBoundary.length} 人から {r.tiedSeats} 人を選ぶ
          </b>
          <div className="chips">
            {r.tiedAtBoundary.map((id) => (
              <label key={id} className={`chip ${picked.has(id) ? "is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={picked.has(id)}
                  onChange={() => {
                    const n = new Set(picked);
                    if (n.has(id)) n.delete(id);
                    else n.add(id);
                    setPicked(n);
                  }}
                />
                {nameOf(id)}
              </label>
            ))}
          </div>
        </div>
      ))}
      <ArmButton
        variant="primary"
        size="lg"
        reason={!pickOk ? `同票の人から、あと ${need - picked.size} 人を選んでください` : null}
        confirm={<>勝ち残り {winners.length} 人で確定します（まだ発表しません。参加者には届きません）</>}
        confirmLabel="確定する"
        run={() => send({ type: "game1/settle", winners }, { quiet: true })}
        doneText="確定しました"
      >
        この内容で勝ち残りを確定
      </ArmButton>
    </Card>
  );
}

/** 開始前に一通り設定する。開始後の変更は例外として、どの回戦から適用されるかを記録する */
function Game1Settings() {
  const { view, send } = useAdmin();
  const g = view.game1;
  const allBallots = g.rooms.flatMap((r) => r.members.map((m) => m.baseBallots));
  const commonBallots = allBallots.length && allBallots.every((b) => b === allBallots[0]) ? allBallots[0]! : GAME1_DEFAULT_BALLOTS;
  const init = () => ({
    names: [...g.roomNames],
    turns: String(g.totalTurns),
    winners: String(g.winnersPerRoom),
    ballots: String(commonBallots),
    unused: g.unusedMode,
    tie: g.tieMode,
    runoffBallots: String(g.runoffBallots),
  });
  const [f, setF] = useState(init);
  const reset = () => setF(init());
  const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : null);
  const changes: { label: string; from: string; to: string; cmd: Command }[] = [];
  if (f.names.join() !== g.roomNames.join()) changes.push({ label: "チームの名前", from: g.roomNames.join("・"), to: f.names.join("・"), cmd: { type: "game1/setRoomNames", names: f.names } });
  if (num(f.turns) !== null && num(f.turns) !== g.totalTurns) changes.push({ label: "回戦数", from: `${g.totalTurns}`, to: `${f.turns}`, cmd: { type: "game1/setTotalTurns", count: num(f.turns)! } });
  if (num(f.winners) !== null && num(f.winners) !== g.winnersPerRoom)
    changes.push({ label: "勝ち残り（各チーム）", from: `${g.winnersPerRoom}人`, to: `${f.winners}人（合計${num(f.winners)! * 3}人）`, cmd: { type: "game1/setWinnersPerRoom", count: num(f.winners)! } });
  const memberIds = g.rooms.flatMap((r) => r.members.map((m) => m.id));
  if (num(f.ballots) !== null && allBallots.some((b) => b !== num(f.ballots)))
    changes.push({ label: "基本の投票権（全員）", from: allBallots.every((b) => b === allBallots[0]) ? `${commonBallots}票` : "人により違う", to: `${f.ballots}票`, cmd: { type: "game1/setBallots", userIds: memberIds, count: num(f.ballots)! } });
  if (f.unused !== g.unusedMode) changes.push({ label: "使わなかった票", from: g.unusedMode === "carry" ? "繰り越し" : "消滅", to: f.unused === "carry" ? "次の回戦に繰り越す" : "消滅する", cmd: { type: "game1/setUnusedMode", mode: f.unused } });
  if (f.tie !== g.tieMode) changes.push({ label: "同票のとき", from: g.tieMode === "runoff" ? "決選投票" : "運営が選ぶ", to: f.tie === "runoff" ? "決選投票" : "運営が選ぶ", cmd: { type: "game1/setTieMode", mode: f.tie } });
  if (num(f.runoffBallots) !== null && num(f.runoffBallots) !== g.runoffBallots)
    changes.push({ label: "決選投票の票数", from: g.runoffBallots ? `${g.runoffBallots}票` : "通常と同じ", to: num(f.runoffBallots) ? `${f.runoffBallots}票` : "通常と同じ", cmd: { type: "game1/setRunoffBallots", count: num(f.runoffBallots)! } });
  const invalid = [f.turns, f.winners, f.ballots, f.runoffBallots].some((v) => num(v) === null) || f.names.some((n) => !n.trim());
  const started = g.phase !== "setup";
  return (
    <div className="settings">
      {started && <p className="note note-warn">ゲームの開始後です。変更は例外として扱い、どの回戦から適用されるかを操作ログに記録します。確定済みの結果は再計算しません。</p>}
      <div className="form-grid">
        {f.names.map((n, i) => (
          <Field key={i} label={`チーム${i + 1}の名前`}>
            <input className="input" value={n} maxLength={20} onChange={(e) => setF({ ...f, names: f.names.map((x, j) => (j === i ? e.target.value : x)) })} />
          </Field>
        ))}
        <Field label="回戦数" hint="基本 7 回戦（1回戦15分）">
          <input className="input input-num" inputMode="numeric" value={f.turns} onChange={(e) => setF({ ...f, turns: e.target.value })} />
        </Field>
        <Field label="勝ち残り（各チーム）" hint="基本 16 人（合計48人）">
          <input className="input input-num" inputMode="numeric" value={f.winners} onChange={(e) => setF({ ...f, winners: e.target.value })} />
        </Field>
        <Field label="基本の投票権（全員・毎回戦）" hint="基本 15 票">
          <input className="input input-num" inputMode="numeric" value={f.ballots} onChange={(e) => setF({ ...f, ballots: e.target.value })} />
        </Field>
        <Field label="使わなかった票">
          <select className="select" value={f.unused} onChange={(e) => setF({ ...f, unused: e.target.value as Game1UnusedMode })}>
            <option value="expire">消滅する</option>
            <option value="carry">次の回戦に繰り越す</option>
          </select>
        </Field>
        <Field label="勝ち残りの境界で同票のとき">
          <select className="select" value={f.tie} onChange={(e) => setF({ ...f, tie: e.target.value as Game1TieMode })}>
            <option value="runoff">決選投票を行う</option>
            <option value="manual">運営が選ぶ</option>
          </select>
        </Field>
        <Field label="決選投票の票数" hint="0 = 通常の回戦と同じ（暫定）">
          <input className="input input-num" inputMode="numeric" value={f.runoffBallots} onChange={(e) => setF({ ...f, runoffBallots: e.target.value })} />
        </Field>
      </div>
      <ChangeList items={changes.map((c) => ({ label: c.label, from: c.from, to: c.to }))} />
      <div className="row">
        <ArmButton
          variant="primary"
          disabled={changes.length === 0 || invalid}
          reason={invalid ? "数値・チーム名を確認してください" : null}
          confirm={<>{changes.length} 件の設定を反映します{started ? "（開始後の変更として記録）" : ""}</>}
          confirmLabel="設定を反映する"
          run={() => sendAll(send, changes.map((c) => c.cmd))}
          doneText="設定を反映しました"
        >
          設定を反映する
        </ArmButton>
        <button type="button" className="btn btn-ghost" onClick={reset} disabled={changes.length === 0}>
          入力を元に戻す
        </button>
      </div>
    </div>
  );
}

function Game1Assign() {
  const { view } = useAdmin();
  const g = view.game1;
  const nameOf = useNameOf();
  return (
    <div>
      <div className="row">
        <ArmCommand
          reason={g.phase !== "setup" ? "開始後は自動で振り分けられません。表の「チームの移動」で1人ずつ移動してください" : null}
          confirm={<>勝ち残りで在室している参加者を3チームに振り分け直します（今の振り分けは消えます）</>}
          confirmLabel="振り分ける"
          command={{ type: "game1/autoAssign" }}
          doneText="振り分けました"
        >
          3チームに自動で振り分け
        </ArmCommand>
      </div>
      {g.unassigned.length > 0 ? (
        <div className="unassigned">
          {/* 多いときは、まず自動の振り分けを促し、1人ずつの一覧は必要なときだけ開く */}
          {g.unassigned.length > 10 && g.phase === "setup" && (
            <p className="note note-warn">
              どのチームにも入っていない勝ち残りが {g.unassigned.length} 人います。まず上の「3チームに自動で振り分け」を使い、その後で必要な人だけ移動してください。
            </p>
          )}
          <details className="unassigned-list" open={g.unassigned.length <= 10}>
            <summary>
              <b>どのチームにも入っていない勝ち残り（{g.unassigned.length} 人）</b>
              {g.unassigned.length > 10 && <span className="muted small">　1人ずつ振り分ける場合は開く</span>}
            </summary>
            <ul className="assign-grid">
              {g.unassigned.map((id) => (
                <UnassignedRow key={id} id={id} name={nameOf(id)} />
              ))}
            </ul>
          </details>
        </div>
      ) : (
        <p className="muted">未所属の勝ち残りはいません。チームの移動は、詳細の表から行えます。</p>
      )}
    </div>
  );
}

/** 未所属の1人を、教室を選んで振り分ける（ボタンを3つ並べず、選択欄1つにして一覧を短くする） */
function UnassignedRow({ id, name }: { id: string; name: string }) {
  const { view, send } = useAdmin();
  const [room, setRoom] = useState("");
  return (
    <li>
      <span className="assign-name" title={name}>
        {name}
      </span>
      <select className="select select-sm" value={room} onChange={(e) => setRoom(e.target.value)} aria-label={`${name}のチーム`}>
        <option value="">チームを選ぶ</option>
        {view.game1.rooms.map((r) => (
          <option key={r.no} value={r.no}>
            {r.name}
          </option>
        ))}
      </select>
      <ActionButton size="sm" disabled={room === ""} run={() => send({ type: "game1/assign", userId: id, room: Number(room) as Game1RoomNo }, { quiet: true })} doneText="">
        入れる
      </ActionButton>
    </li>
  );
}

/** 投票権・累計得票の移動（入力 → 移動前後を確認 → 確定） */
function Game1Transfer() {
  const { view, send } = useAdmin();
  const g = view.game1;
  const members = useMemo(() => g.rooms.flatMap((r) => r.members.map((m) => ({ ...m, roomName: r.name }))), [g.rooms]);
  const users = view.users.filter((u) => members.some((m) => m.id === u.id));
  const [kind, setKind] = useState<"ballots" | "votes">("ballots");
  const [scope, setScope] = useState<Game1TransferScope>("turn");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [count, setCount] = useState("1");
  const n = /^\d+$/.test(count) ? Number(count) : 0;
  const a = members.find((m) => m.id === from);
  const b = members.find((m) => m.id === to);
  const field = kind === "ballots" ? "ballots" : "total";
  const have = a ? (kind === "ballots" ? a.ballots - (g.phase === "voting" ? a.used : 0) : a.total) : 0;
  const error = !a || !b ? "移動元と移動先を選んでください" : a.id === b.id ? "同じ人は選べません" : n <= 0 ? "1以上を入力してください" : n > have ? `移動できるのは ${have} ${kind === "ballots" ? "票（未使用分）" : "票"}までです` : null;
  const cmd: Command | null =
    a && b ? (kind === "ballots" ? { type: "game1/transferBallots", from: a.id, to: b.id, count: n, scope } : { type: "game1/transferVotes", from: a.id, to: b.id, count: n }) : null;
  const when = kind === "votes" ? "累計得票（順位に反映。チームが違ってもよい）" : scope === "permanent" ? "以降のすべての回戦の基本の投票権" : g.phase === "voting" ? `ターン${g.turn}の持ち票だけ` : `次の回戦（ターン${g.turn + 1}）の持ち票だけ`;
  return (
    <div className="transfer">
      <div className="seg">
        <button type="button" className={`seg-item ${kind === "ballots" ? "is-selected" : ""}`} onClick={() => setKind("ballots")}>
          投票権（持ち票）
        </button>
        <button type="button" className={`seg-item ${kind === "votes" ? "is-selected" : ""}`} onClick={() => setKind("votes")}>
          累計得票
        </button>
      </div>
      {kind === "ballots" && (
        <div className="seg">
          <button type="button" className={`seg-item ${scope === "turn" ? "is-selected" : ""}`} onClick={() => setScope("turn")}>
            この回戦だけ
          </button>
          <button type="button" className={`seg-item ${scope === "permanent" ? "is-selected" : ""}`} onClick={() => setScope("permanent")}>
            以降の回戦も
          </button>
        </div>
      )}
      <div className="form-grid">
        <Field label="移動元">
          <UserPicker users={users} value={from} onChange={setFrom} />
        </Field>
        <Field label={kind === "ballots" ? "票数" : "票数（累計得票）"}>
          <input className="input input-num" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="移動先">
          <UserPicker users={users} value={to} onChange={setTo} exclude={from ? [from] : []} />
        </Field>
      </div>
      {a && b && (
        <table className="tbl tbl-compact preview-table">
          <thead>
            <tr>
              <th></th>
              <th>チーム</th>
              <th className="num">移動前</th>
              <th className="num">移動後</th>
            </tr>
          </thead>
          <tbody>
            {[a, b].map((m, i) => (
              <tr key={m.id}>
                <td>
                  <b>{m.name}</b>
                </td>
                <td>{m.roomName}</td>
                <td className="num">{m[field]}</td>
                <td className="num">
                  <b>{m[field] + (i === 0 ? -n : n)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">対象：{when}。使わなかった票の繰り越しとは別に数えます。</p>
      <ArmButton
        variant="primary"
        reason={error}
        confirm={
          <>
            {a?.name} → {b?.name}：{kind === "ballots" ? "投票権" : "累計得票"} {n} 票（{when}）
          </>
        }
        confirmLabel="移動を確定する"
        run={() => send(cmd!, { quiet: true })}
        onDone={() => {
          setFrom("");
          setTo("");
          setCount("1");
        }}
        doneText="移動しました"
      >
        移動を確定する
      </ArmButton>
    </div>
  );
}

function Game1Fix() {
  const { view, send } = useAdmin();
  const g = view.game1;
  const members = g.rooms.flatMap((r) => r.members);
  const users = view.users.filter((u) => members.some((m) => m.id === u.id));
  const [who, setWho] = useState("");
  const [total, setTotal] = useState("");
  const m = members.find((x) => x.id === who);
  return (
    <div className="fix">
      <div className="row">
        <span>フェーズを直接変更（今：{phaseLabel(g.phase)}）：</span>
        {(["setup", "voting", "result"] as const).map((p) => (
          <ArmCommand key={p} size="sm" disabled={g.phase === p} confirm={<>フェーズだけを「{phaseLabel(p)}」に変えます（得票・投票は変わりません）</>} confirmLabel="変更する" command={{ type: "game1/setPhase", phase: p }}>
            {phaseLabel(p)}
          </ArmCommand>
        ))}
      </div>
      <div className="row">
        <span>累計得票の直接編集：</span>
        <UserPicker users={users} value={who} onChange={(id) => (setWho(id), setTotal(String(members.find((x) => x.id === id)?.total ?? "")))} />
        <input className="input input-num" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} aria-label="累計得票" />
        <ArmButton
          disabled={!m || !/^-?\d+$/.test(total)}
          confirm={
            <>
              {m?.name} の累計得票を {m?.total} → {total} にします
            </>
          }
          confirmLabel="変更する"
          run={() => send({ type: "game1/setTotal", userId: who, total: Number(total) }, { quiet: true })}
        >
          変更
        </ArmButton>
      </div>
    </div>
  );
}
