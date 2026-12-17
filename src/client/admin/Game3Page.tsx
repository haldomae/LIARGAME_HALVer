// 少数決：オーナー選出 → 質問の承認 → 投票 → 締切 → 自動判定の確認 → 結果公開 → 次のターン、を段階ごとに出す
// 通常の結果確定に全員分のチェックボックスは出さない（自動判定を使う）。手動の確定・フェーズ変更は例外操作に分ける
import { useEffect, useState } from "react";
import { voidReason, type Game3Phase } from "../../shared/games/game3";
import { ActionButton, ArmButton, ArmCommand, Badge, Card, CommandButton, Field, Fold, Stat, UserPicker, phaseLabel, sendAll, useAdmin, useNameOf } from "./ui";

const STEPS: { phase: Game3Phase[]; label: string }[] = [
  { phase: ["setup"], label: "オーナー選出" },
  { phase: ["question"], label: "質問の承認" },
  { phase: ["voting"], label: "投票" },
  { phase: ["closed"], label: "締切・判定" },
  { phase: ["result", "finished"], label: "結果公開" },
];

export function Game3Page() {
  const { view } = useAdmin();
  const g = view.game3;
  const current = STEPS.findIndex((s) => s.phase.includes(g.phase));
  return (
    <div className="page">
      <Card
        tone="focus"
        title={
          <>
            進行　<Badge tone="navy">ターン {g.turn}{g.revote ? `（再投票 ${g.revotesUsed}回目）` : ""}</Badge> <Badge tone={g.phase === "voting" ? "ok" : "info"}>{phaseLabel(g.phase)}</Badge>
          </>
        }
      >
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.label} className={i < current ? "is-done" : i === current ? "is-current" : ""}>
              {s.label}
            </li>
          ))}
        </ol>
        <div className="stats">
          <Stat label="勝ち残り" value={`${g.activeCount} 人`} sub="最後の1人まで続ける" tone={g.activeCount <= 2 ? "warn" : "plain"} />
          <Stat label="オーナー" value={g.ownerId ? <OwnerName id={g.ownerId} /> : "未選出"} />
          <Stat label="投票（勝ち残り・必須）" value={g.phase === "voting" || g.phase === "closed" ? `${countAnswered(view)} / ${countRequired(view)}` : "-"} />
          <Stat label="敗退者の任意投票" value={g.phase === "voting" || g.phase === "closed" ? `${g.answers.filter((a) => !a.active && !a.left && a.answer).length} 人` : "-"} />
        </div>
        <StepAction />
      </Card>
      <Fold id="g3-answers" title="投票の状況（管理画面だけ）" hint="誰が投票したか">
        <Answers />
      </Fold>
      <Fold id="g3-history" title="これまでの結果" hint={`${g.history.length} 件`}>
        <History />
      </Fold>
      <Fold id="g3-settings" title="ゲーム設定" hint={`再投票：${g.maxRevotes === 0 ? "無制限" : `1ターン${g.maxRevotes}回まで`}`}>
        <Settings />
      </Fold>
      <Fold id="g3-fix" title="修正用（例外操作）" tone="warn" hint="手動での勝ち残りの確定・フェーズの変更（復活・敗退は参加者管理で）">
        <Fix />
      </Fold>
    </div>
  );
}

function OwnerName({ id }: { id: string }) {
  const nameOf = useNameOf();
  return <>{nameOf(id)}</>;
}

const countRequired = (view: ReturnType<typeof useAdmin>["view"]) => view.game3.answers.filter((a) => a.active && !a.left).length;
const countAnswered = (view: ReturnType<typeof useAdmin>["view"]) => view.game3.answers.filter((a) => a.active && !a.left && a.answer).length;

/** 今の段階で行う操作 */
function StepAction() {
  const { view, send } = useAdmin();
  const g = view.game3;
  const nameOf = useNameOf();
  const [question, setQuestion] = useState(g.question);
  useEffect(() => setQuestion(g.question), [g.question]);
  const [owner, setOwner] = useState("");
  const activeUsers = view.users.filter((u) => u.status === "active" && !u.left);

  if (g.phase === "finished") {
    return (
      <div className="primary-action">
        <p className="big-result">
          少数決は終了しました。最終勝者：<b>{g.survivors.map(nameOf).join("、") || "なし"}</b>
        </p>
        <p className="muted">次は「メダル取引」で約束済みの取引を履行し、取引を締め切ってから「最終結果」で集計します。</p>
      </div>
    );
  }
  if (g.phase === "setup" || g.phase === "result") {
    const last = g.history.at(-1);
    const isVoid = g.phase === "result" && last && last.turn === g.turn && last.majority === null;
    return (
      <div className="primary-action stack">
        {g.phase === "result" && last && last.turn === g.turn && <ResultSummary r={last} />}
        {isVoid && (
          <div className="row">
            <ArmCommand variant="primary" size="lg" reason={g.canRevote ? null : "再投票の回数の上限です（設定で変えられます）"} confirm="同じ質問で再投票を始めます（ターン数には数えません）" confirmLabel="再投票を開始" command={{ type: "game3/revote" }}>
              同じ質問で再投票
            </ArmCommand>
            <span className="muted">または、オーナーを選び直して次のターンへ</span>
          </div>
        )}
        <div className="row">
          <span>オーナー：{g.ownerId ? <b>{nameOf(g.ownerId)}</b> : <span className="muted">未選出</span>}</span>
          <ActionButton run={() => send({ type: "game3/randomOwner" }, { quiet: true })} doneText="選びました">
            勝ち残りからランダムに選ぶ
          </ActionButton>
          <UserPicker users={activeUsers} value={owner} onChange={setOwner} placeholder="手動で選ぶ（名前で検索）" />
          <ActionButton disabled={!owner} run={() => send({ type: "game3/setOwner", userId: owner }, { quiet: true })} onDone={() => setOwner("")}>
            この人にする
          </ActionButton>
        </div>
        <ArmCommand
          variant={isVoid ? "default" : "primary"}
          size="lg"
          reason={g.startBlockedReason ?? (g.ownerId ? null : "先にオーナーを選んでください")}
          confirm={<>ターン{g.turn + 1}を始めます。オーナー（{nameOf(g.ownerId)}）のスマホで質問を入力してもらいます</>}
          confirmLabel="ターンを開始"
          command={{ type: "game3/startTurn" }}
        >
          ターン{g.turn + 1}を開始（質問の入力へ）
        </ArmCommand>
      </div>
    );
  }
  if (g.phase === "question") {
    const edited = question.trim() !== g.question;
    return (
      <div className="primary-action stack">
        <div>
          オーナー <b>{nameOf(g.ownerId)}</b> の質問：
          {g.questionSubmitted ? <Badge tone="warn">確認待ち</Badge> : <Badge tone="muted">まだ送られていません</Badge>}
        </div>
        <Field label="質問（必要なら修正してから承認）" wide>
          <textarea className="input textarea" rows={2} maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="オーナーが送るとここに表示されます。運営が入力することもできます" />
        </Field>
        <ArmButton
          variant="primary"
          size="lg"
          reason={!question.trim() ? "質問がまだありません" : null}
          confirm={
            <>
              「{question.trim()}」{edited ? "（運営が修正）" : ""}で投票を始めます。参加者・中継画面に質問が公開されます
            </>
          }
          confirmLabel="承認して投票開始"
          run={() => sendAll(send, [...(edited ? [{ type: "game3/setQuestion" as const, text: question.trim() }] : []), { type: "game3/openVoting" }])}
        >
          質問を承認して投票を開始
        </ArmButton>
      </div>
    );
  }
  if (g.phase === "voting") {
    const req = countRequired(view);
    const ans = countAnswered(view);
    return (
      <div className="primary-action stack">
        <p>
          質問：<b>{g.question}</b>
        </p>
        <div className="meter meter-lg">
          <span style={{ width: `${req ? (ans / req) * 100 : 0}%` }} />
          <em>
            勝ち残りの投票 {ans} / {req} 人（未投票 {req - ans} 人は締切後に敗退）
          </em>
        </div>
        <ArmCommand variant="primary" size="lg" confirm={<>投票を締め切ります（未投票の勝ち残り {req - ans} 人）。結果はまだ公開しません</>} confirmLabel="締め切る" command={{ type: "game3/close" }}>
          投票を締め切る
        </ArmCommand>
      </div>
    );
  }
  // closed：自動判定を確認して公開
  const p = g.preview;
  return (
    <div className="primary-action stack">
      {p && (
        <div className="judge">
          <div className="tally">
            <span className={`tally-side ${p.majority === "yes" ? "is-major" : p.majority === "no" ? "is-minor" : ""}`}>
              YES <b>{p.yes}</b>
            </span>
            <span className={`tally-side ${p.majority === "no" ? "is-major" : p.majority === "yes" ? "is-minor" : ""}`}>
              NO <b>{p.no}</b>
            </span>
          </div>
          {p.majority === null ? (
            <p className="note note-warn">
              <b>無効（{p.voidReason}）</b>：誰も敗退しません。公開した後、同じ質問で再投票します
            </p>
          ) : (
            <p>
              少数派：<b>{p.majority === "yes" ? "NO" : "YES"}</b>　敗退：<b>{p.eliminatedIds.length} 人</b>（多数派 {p.eliminatedIds.length - p.noAnswerIds.length} 人・未投票 {p.noAnswerIds.length} 人）　→ 勝ち残り <b>{p.survivorsAfter} 人</b>
              {p.survivorsAfter === 1 && <Badge tone="ok">最後の1人が決まり、少数決が終了します</Badge>}
            </p>
          )}
          {p.noAnswerIds.length > 0 && <p className="muted small">未投票で敗退：{p.noAnswerIds.map(nameOf).join("、")}</p>}
        </div>
      )}
      <ArmCommand variant="primary" size="lg" confirm="この判定で結果を公開します（全員の画面に一斉に出て、敗退が確定します）" confirmLabel="結果を公開" command={{ type: "game3/reveal" }} doneText="公開しました">
        結果を公開する
      </ArmCommand>
    </div>
  );
}

function ResultSummary({ r }: { r: ReturnType<typeof useAdmin>["view"]["game3"]["history"][number] }) {
  return (
    <p className="big-result">
      ターン{r.turn}
      {r.revote ? "（再投票）" : ""}の結果：YES {r.yes} / NO {r.no}
      {r.majority === null ? <Badge tone="warn">無効（{voidReason(r)}）・敗退なし</Badge> : <>敗退 {r.eliminatedNames.length} 人{r.noAnswerNames.length > 0 && `（未投票 ${r.noAnswerNames.length} 人）`}</>}
    </p>
  );
}

function Answers() {
  const { view } = useAdmin();
  const rows = view.game3.answers.filter((a) => a.active || a.answer);
  return (
    <div className="chips">
      {rows.map((a) => (
        <span key={a.id} className={`chip ${a.answer ? "is-on" : ""} ${a.active ? "" : "is-muted"}`} title={a.active ? "勝ち残り" : "敗退（任意）"}>
          {a.name}
          {a.left ? "（退室）" : a.answer ? "：済" : a.active ? "：未" : ""}
        </span>
      ))}
    </div>
  );
}

function History() {
  const { view } = useAdmin();
  const h = view.game3.history;
  if (h.length === 0) return <p className="muted">まだ結果はありません</p>;
  return (
    <div className="table-wrap">
      <table className="tbl tbl-compact">
        <thead>
          <tr>
            <th>ターン</th>
            <th>質問</th>
            <th className="num">YES</th>
            <th className="num">NO</th>
            <th>結果</th>
          </tr>
        </thead>
        <tbody>
          {[...h].reverse().map((r, i) => (
            <tr key={i}>
              <td>
                {r.turn}
                {r.revote && "（再）"}
              </td>
              <td>{r.question}</td>
              <td className="num">{r.yes}</td>
              <td className="num">{r.no}</td>
              <td>{r.majority === null ? `無効（${voidReason(r)}）` : `${r.majority === "yes" ? "NO" : "YES"}が少数派・敗退 ${r.eliminatedNames.length} 人`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Settings() {
  const { view } = useAdmin();
  const g = view.game3;
  const [n, setN] = useState(String(g.maxRevotes));
  return (
    <div className="row">
      <Field label="1ターンの再投票の回数" hint="0 = 無制限（最後の1人まで続ける・基本）">
        <input className="input input-num" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} />
      </Field>
      <CommandButton variant="primary" disabled={!/^\d+$/.test(n) || Number(n) === g.maxRevotes} command={() => ({ type: "game3/setMaxRevotes", count: Number(n) })}>
        反映する
      </CommandButton>
      <p className="muted small">同数・片方が0票・勝ち残りが0人になる結果は無効にして再投票します。オーナーも投票します。</p>
    </div>
  );
}

function Fix() {
  const { view, send } = useAdmin();
  const g = view.game3;
  const nameOf = useNameOf();
  const [picked, setPicked] = useState<string[]>([]);
  const [who, setWho] = useState("");
  return (
    <div className="fix">
      <div className="row">
        <span>フェーズを直接変更（今：{phaseLabel(g.phase)}）：</span>
        {(["setup", "question", "voting", "closed", "result"] as const).map((p) => (
          <ArmCommand key={p} size="sm" disabled={g.phase === p} confirm={<>フェーズだけを「{phaseLabel(p)}」に変えます（敗退の状態は変わりません）</>} confirmLabel="変更する" command={{ type: "game3/setPhase", phase: p }}>
            {phaseLabel(p)}
          </ArmCommand>
        ))}
      </div>
      <div className="stack">
        <span>勝ち残りを手動で確定（選んだ人を勝ち残り、それ以外の勝ち残りを敗退にして終了）：</span>
        <div className="row">
          <UserPicker users={view.users.filter((u) => !picked.includes(u.id))} value={who} onChange={(id) => (id && setPicked([...picked, id]), setWho(""))} placeholder="名前で検索して追加" />
          {picked.map((id) => (
            <button key={id} type="button" className="chip is-on" onClick={() => setPicked(picked.filter((x) => x !== id))}>
              {nameOf(id)} ×
            </button>
          ))}
        </div>
        <ArmButton
          variant="danger"
          confirm={<>勝ち残りを「{picked.map(nameOf).join("、") || "なし（0人）"}」で確定して少数決を終了します</>}
          confirmLabel="手動で確定"
          run={() => send({ type: "game3/settle", survivors: picked }, { quiet: true })}
        >
          手動で確定
        </ArmButton>
      </div>
    </div>
  );
}
