// 少数決：投票 → 投票完了（自分がどちらに入れたか） → 投票結果
// 表示する内容と条件は、デバッグ用画面（旧 PlayerPage の Game3Area）と同じ。見た目だけを変えている
// 勝ち残りの人は投票が必須（投票しないと敗退）。敗退した人の投票は任意（票は判定に数えるが、復活はしない）
import { useState } from "react";
import type { Command } from "../../shared/commands";
import { GAME3_END_THRESHOLD, voidReason, type Game3Answer, type Game3Phase, type Game3PlayerView } from "../../shared/games/game3";
import type { User } from "../../shared/types";
import { ActionCard, Banner, ChoiceButton, FramedCard, GoldButton, Notice, ScreenTitle, StatusRow, pad2 } from "./components";

const ANSWER_LABEL = { yes: "YES", no: "NO" } as const;
const ANSWER_JA = { yes: "はい", no: "いいえ" } as const;

const PHASE_LABEL: Record<Game3Phase, string> = {
  setup: "準備中",
  question: "質問を作成中",
  voting: "投票受付中",
  closed: "投票締切",
  result: "結果発表",
  finished: "ゲーム終了",
};

export function Game3Screen({ game, me, send }: { game: Game3PlayerView; me: User; send: (c: Command) => void }) {
  const [question, setQuestion] = useState(game.question ?? "");
  const r = game.result;
  const eliminated = me.status === "eliminated";
  // このターンより前に敗退していた人（このターンの結果で敗退した人を除く）。勝ち負けの表示を変える
  const eliminatedBefore = eliminated && !(r?.eliminatedNames.includes(me.name) ?? false);
  const answer = (a: Game3Answer) => {
    if (game.myAnswer === a) return;
    send({ type: "game3/answer", answer: a });
  };

  return (
    <div className="nr-game">
      <ScreenTitle title="少数決" turn={game.turn} />
      <StatusRow
        label={game.revote && (game.phase === "voting" || game.phase === "closed") ? `再投票・${PHASE_LABEL[game.phase]}` : PHASE_LABEL[game.phase]}
        live={game.phase === "voting"}
        right={game.progress ? `勝ち残り ${game.progress.answered} / ${game.progress.total} 名 投票済み` : `勝ち残り ${game.activeCount} 名`}
      />
      <p className="nr-meta">
        <span className="nr-label">オーナー</span>
        {game.ownerName ?? "未定"}
        {game.isOwner && <span className="nr-meta-note">あなたがオーナーです</span>}
      </p>
      <Game3Action game={game} />
      {/* 敗退した人には、投票が任意であることをはっきり伝える */}
      {eliminated && game.phase !== "finished" && game.phase !== "voting" && (
        <p className="nr-elim-note">敗退後も投票できます（任意）。あなたの票も多数派・少数派の判定に数えますが、復活はしません。</p>
      )}
      {game.revote && game.phase === "voting" && <p className="nr-hint">前回が無効だったため、同じ質問で再投票します（ターン数には数えません）</p>}

      {game.phase === "setup" && <Notice title="まもなく始まります" />}
      {game.excluded && game.phase !== "finished" && <Notice title="途中退室中のため、投票の対象外です" sub="戻ったら運営に声をかけてください" />}

      {game.phase === "question" &&
        (game.isOwner ? (
          <FramedCard label={`質問 ${pad2(game.turn)}`} ornament={false}>
            <p className="nr-text">YES / NO で答えられる質問を入力して、運営に送ってください。運営が確認してから投票が始まります。</p>
            <textarea className="nr-textarea" rows={4} value={question} onChange={(e) => setQuestion(e.target.value)} aria-label="質問" />
            <GoldButton onClick={() => send({ type: "game3/setQuestion", text: question })}>{game.questionPending ? "送り直す" : "運営に送る"}</GoldButton>
            {game.questionPending && game.question && <p className="nr-text nr-dim">運営が確認しています：「{game.question}」</p>}
          </FramedCard>
        ) : (
          <Notice title="オーナーが質問を考えています…" />
        ))}

      {game.question && game.phase !== "question" && (
        <FramedCard label={`質問 ${pad2(game.turn)}${game.revote ? "・再投票" : ""}`}>
          <p className="nr-question">{game.question}</p>
        </FramedCard>
      )}

      {game.phase === "voting" && (
        <>
          <div className="nr-choices">
            {(["yes", "no"] as const).map((a) => (
              <ChoiceButton key={a} en={ANSWER_LABEL[a]} ja={ANSWER_JA[a]} selected={game.myAnswer === a} disabled={!game.canAnswer} onClick={() => answer(a)} />
            ))}
          </div>
          <p className="nr-hint" aria-live="polite">
            {game.myAnswer === null ? (
              "回答をひとつ選択してください"
            ) : (
              <>
                <b>{ANSWER_LABEL[game.myAnswer]}</b> に投票済み
                <br />
                締切までは、もう一方を選ぶと変更できます
              </>
            )}
          </p>
        </>
      )}

      {game.phase === "closed" && (
        <Notice
          title="投票完了"
          sub={`${game.myAnswer ? `あなたは ${ANSWER_LABEL[game.myAnswer]} に入れました。` : "あなたは投票しませんでした。"}結果の発表をお待ちください。`}
        />
      )}

      {r && (
        <div className="nr-result">
          <div className="nr-tally">
            {(["yes", "no"] as const).map((a) => {
              const minority = r.majority !== null && r.majority !== a;
              return (
                <div key={a} className={`nr-tally-cell ${minority ? "is-minority" : ""} ${game.myAnswer === a ? "is-mine" : ""}`}>
                  {minority && <span className="nr-stamp">少数派</span>}
                  {game.myAnswer === a && <span className="nr-tally-mine">あなたの投票</span>}
                  <span className="nr-tally-ja">{ANSWER_JA[a]}</span>
                  <span className="nr-tally-en">{ANSWER_LABEL[a]}</span>
                  <span className="nr-tally-count">
                    {r[a]}
                    <small>票</small>
                  </span>
                </div>
              );
            })}
          </div>
          <p className={`nr-verdict ${r.majority === null ? "is-void" : ""}`}>
            {r.majority === null ? `${voidReason(r)}のため、このターンは無効です` : `少数派は「${ANSWER_LABEL[r.majority === "yes" ? "no" : "yes"]}」`}
          </p>
          {eliminatedBefore ? (
            game.myOutcome !== "no_answer" &&
            game.myOutcome !== null && (
              <Banner
                tone="neutral"
                title={game.myOutcome === "minority" ? "少数派でした" : game.myOutcome === "majority" ? "多数派でした" : `${voidReason(r)}のため無効です`}
                sub="敗退中のため、あなたの結果は変わりません"
              />
            )
          ) : (
            <>
              {game.myOutcome === "minority" && <Banner tone="win" title="少数派です。勝ち！" />}
              {game.myOutcome === "majority" && <Banner tone="lose" title="多数派でした。負け…" />}
              {game.myOutcome === "void" && <Banner tone="neutral" title={`${voidReason(r)}のため無効です`} />}
            </>
          )}
          {game.myOutcome === "no_answer" &&
            (r.noAnswerNames.includes(me.name) ? (
              <Banner tone="lose" title="投票しなかったため敗退しました" />
            ) : (
              <p className="nr-hint">あなたは投票しませんでした</p>
            ))}
          {r.eliminatedNames.length > 0 && (
            <p className="nr-names">
              <span className="nr-label">このターンの敗退者</span>
              {r.eliminatedNames.join("、")}
            </p>
          )}
          {game.phase === "result" && game.activeCount <= GAME3_END_THRESHOLD && (
            <Notice title={`勝ち残りが ${game.activeCount} 人になりました`} sub="少数決はまもなく終了します。運営の案内をお待ちください" />
          )}
        </div>
      )}

      {game.survivorNames && (
        <div className="nr-result">
          {game.mySurvival === "survivor" ? <Banner tone="win" title="あなたは勝ちました" /> : <Banner tone="neutral" title="少数決は終了しました" />}
          <p className="nr-names">
            <span className="nr-label">勝ち残った人</span>
            {game.survivorNames.length > 0 ? game.survivorNames.join("、") : "なし（0人）"}
          </p>
        </div>
      )}
    </div>
  );
}

/** 操作すべき内容（少数決） */
function Game3Action({ game }: { game: Game3PlayerView }) {
  if (game.phase === "question") {
    return game.isOwner ? (
      <ActionCard title="質問を入力してください" sub="Yes / No で答えられる質問にします" />
    ) : (
      <ActionCard tone="wait" title="オーナーが質問を考えています" />
    );
  }
  if (game.phase === "voting") {
    if (game.myAnswer !== null) {
      return <ActionCard tone="done" title={`${ANSWER_LABEL[game.myAnswer]} に投票しました`} sub="締切までは、もう一方を選ぶと変更できます" />;
    }
    return game.mustAnswer ? (
      <ActionCard title="YES か NO を選んでください" sub="勝ち残っている人は投票が必須です。投票しないと敗退します" />
    ) : (
      <ActionCard title="投票できます（任意）" sub="敗退後の投票は任意です。票は判定に数えますが、復活はしません" />
    );
  }
  if (game.phase === "setup") return <ActionCard tone="wait" title="まもなく少数決が始まります" />;
  return null;
}
