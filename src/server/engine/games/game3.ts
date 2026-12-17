// ゲーム3：少数決
// 参加者は敗退した人も含めた全ユーザー（オーナーも投票する）。オーナー（1名）が出す Yes / No の質問に答え、少数派が勝ち。
// 勝ち残り（有効なユーザー）は投票が必須：多数派になるか、投票しなかったら、発表の時点で敗退する。
// 敗退者の投票は任意。敗退者の票も多数・少数の判定に数えるが、敗退者は復活しない。
// 同数・片方が0票・勝ち残りが0人になるターンは無効で、誰も敗退しない（投票しなかった人も）。運営が再投票する
// 途中退室中の人は投票の対象外（投票できず、投票しなくても敗退しない。勝ち残りの扱いは運営が明示的に処理する）
// 勝ち残りが最後の1人になったら、結果の発表と同時に少数決を終了する
import type {
  Game3Preview,
  Game3AdminView,
  Game3Answer,
  Game3Command,
  Game3MyOutcome,
  Game3Phase,
  Game3PlayerView,
  Game3Progress,
  Game3ResultView,
  Game3ScreenView,
} from "../../../shared/games/game3";
import { GAME3_END_THRESHOLD, isVoidTally, voidReason } from "../../../shared/games/game3";
import type { UserId } from "../../../shared/types";
import { requireAdmin, requirePlayer } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import type { GameModule } from "./types";

/** 1ターンの結果（保存用。名前ではなくIDで持つ） */
export interface Game3TurnResult {
  turn: number;
  /** 再投票の結果か */
  revote?: boolean;
  question: string;
  yes: number;
  no: number;
  majority: Game3Answer | null;
  /** このターンで敗退にしたユーザー */
  eliminated: UserId[];
  /** そのうち、投票しなかったために敗退にしたユーザー（以前の保存データにはない） */
  noAnswer?: UserId[];
  /** 発表時点の投票（自分の結果を出すために残す） */
  answers: Record<UserId, Game3Answer>;
}

export interface Game3State {
  phase: Game3Phase;
  turn: number;
  ownerId: UserId | null;
  question: string;
  /** 今のターンの投票。ユーザーID → Yes / No */
  answers: Record<UserId, Game3Answer>;
  results: Game3TurnResult[];
  /** 管理者が確定した勝ち残りの人（未確定なら空） */
  survivors: UserId[];
  /** 勝ち残りを確定したか（0人で確定した場合と、未確定を見分けるため） */
  settled: boolean;
  /** 今の投票が再投票か（ターン数には数えない） */
  revote: boolean;
  /** このターンで行った再投票の回数 */
  revotesUsed: number;
  /** 1ターンに再投票できる回数 */
  maxRevotes: number;
  /** オーナーが質問を送ったか（運営の確認待ち。新しいターンで戻る） */
  questionSubmitted: boolean;
}

export function createGame3State(): Game3State {
  return {
    phase: "setup",
    turn: 0,
    ownerId: null,
    question: "",
    answers: {},
    results: [],
    survivors: [],
    settled: false,
    revote: false,
    revotesUsed: 0,
    // 無効なターンは最後の1人が決まるまで何度でも再投票する（2026-12-17 確定。0 = 無制限）
    maxRevotes: 0,
    questionSubmitted: false,
  };
}

const MAX_QUESTION_LENGTH = 200;
const ANSWER_LABEL = { yes: "Yes", no: "No" } as const;

/** 投票できる人（敗退者とオーナーを含む全ユーザー。途中退室中の人は除く） */
function voterIds(state: RootState): UserId[] {
  return state.userOrder.filter((id) => !state.users[id]?.left);
}

/** 投票が必須の人（勝ち残りで、途中退室していない人） */
function requiredIds(state: RootState): UserId[] {
  return voterIds(state).filter((id) => state.users[id]?.status === "active");
}

/**
 * 発表したときの結果を計算する（状態は変えない）。
 * 多数派と投票しなかった勝ち残りが敗退する。ただし、同数・片方が0票・勝ち残りが0人になるときは無効（誰も敗退しない）
 */
function judge(state: RootState): Game3Preview {
  const { yes, no } = count(state);
  const tallyMajority: Game3Answer | null = isVoidTally(yes, no) ? null : yes > no ? "yes" : "no";
  const eliminatedIds: UserId[] = [];
  const noAnswerIds: UserId[] = [];
  if (tallyMajority !== null) {
    for (const id of requiredIds(state)) {
      const answer = state.game3.answers[id];
      if (answer === tallyMajority || !answer) {
        eliminatedIds.push(id);
        if (!answer) noAnswerIds.push(id);
      }
    }
  }
  const active = activeCount(state);
  // 勝ち残りが0人になるなら無効にして再投票する（全員が多数派・未投票のときなど）
  if (tallyMajority !== null && active > 0 && active - eliminatedIds.length <= 0) {
    return { yes, no, majority: null, voidReason: voidReason({ yes, no, majority: tallyMajority }), eliminatedIds: [], noAnswerIds: [], survivorsAfter: active };
  }
  return {
    yes,
    no,
    majority: tallyMajority,
    voidReason: tallyMajority === null ? voidReason({ yes, no }) : null,
    eliminatedIds,
    noAnswerIds,
    survivorsAfter: active - eliminatedIds.length,
  };
}

/** 新しいターンを始められない理由（始められるなら null） */
function startBlockedReason(state: RootState): string | null {
  const g = state.game3;
  if (g.phase === "voting" || g.phase === "closed") return "投票中のターンがあります。先に締め切って結果を発表してください";
  if (g.phase === "finished" && g.settled) return "少数決は終了しています（勝ち残りを確定済み）。続ける場合は、例外操作でフェーズを戻してください";
  if (activeCount(state) <= GAME3_END_THRESHOLD) return `勝ち残りが ${activeCount(state)} 人のため、新しいターンは始められません`;
  return null;
}

function count(state: RootState): { yes: number; no: number } {
  let yes = 0;
  let no = 0;
  for (const id of voterIds(state)) {
    const a = state.game3.answers[id];
    if (a === "yes") yes++;
    else if (a === "no") no++;
  }
  return { yes, no };
}

function progress(state: RootState): Game3Progress | null {
  const g = state.game3;
  if (g.phase !== "voting" && g.phase !== "closed") return null;
  const ids = voterIds(state);
  const active = requiredIds(state);
  const others = ids.filter((id) => state.users[id]?.status !== "active");
  return { answered: active.filter((id) => g.answers[id]).length, total: active.length, optional: others.filter((id) => g.answers[id]).length };
}

/** 質問を見せてよいか（投票が始まるまではオーナーと管理者だけが知っている） */
function questionIsPublic(phase: Game3Phase): boolean {
  return phase === "voting" || phase === "closed" || phase === "result" || phase === "finished";
}

function resultView(state: RootState, r: Game3TurnResult): Game3ResultView {
  return {
    turn: r.turn,
    revote: r.revote ?? false,
    question: r.question,
    yes: r.yes,
    no: r.no,
    majority: r.majority,
    eliminatedNames: r.eliminated.map((id) => userName(state, id)),
    noAnswerNames: (r.noAnswer ?? []).map((id) => userName(state, id)),
  };
}

/** 今のターンの結果（発表済みのときだけ） */
function currentResult(state: RootState): Game3TurnResult | null {
  const g = state.game3;
  if (g.phase !== "result" && g.phase !== "finished") return null;
  const last = g.results.at(-1);
  return last && last.turn === g.turn ? last : null;
}

function myOutcome(userId: UserId, r: Game3TurnResult): Game3MyOutcome {
  const mine = r.answers[userId];
  if (!mine) return "no_answer";
  if (r.majority === null) return "void";
  return mine === r.majority ? "majority" : "minority";
}

/** 勝ち残った人の名前。確定して終了したときだけ見せる（0人で確定したときは空の一覧） */
function survivorNames(state: RootState): string[] | null {
  const g = state.game3;
  if (g.phase !== "finished" || !g.settled) return null;
  return g.survivors.map((id) => userName(state, id));
}

/** 勝ち残り（有効）の人数 */
function activeCount(state: RootState): number {
  return state.userOrder.filter((id) => state.users[id]?.status === "active").length;
}

/** 再投票を始められるか：今のターンの結果が無効で、再投票の回数が残っている */
function canRevote(state: RootState): boolean {
  const g = state.game3;
  const last = g.results.at(-1);
  return g.phase === "result" && !!last && last.turn === g.turn && last.majority === null && (g.maxRevotes === 0 || g.revotesUsed < g.maxRevotes);
}

export const game3: GameModule<Game3Command, Game3PlayerView, Game3ScreenView, Game3AdminView> = {
  handle(draft, actor, cmd) {
    const g = draft.game3;

    if (cmd.type === "game3/answer") {
      const voter = requirePlayer(actor);
      if (draft.screen !== "game3") throw new GameError("今は少数決の時間ではありません");
      if (g.phase !== "voting") throw new GameError("今は投票できません");
      if (cmd.answer !== "yes" && cmd.answer !== "no") throw new GameError("Yes か No で答えてください");
      if (draft.users[voter]?.left) throw new GameError("途中退室中のため投票できません。運営に声をかけてください");
      g.answers[voter] = cmd.answer;
      return `${userName(draft, voter)} が投票`;
    }

    if (cmd.type === "game3/setQuestion") {
      // オーナーは自分のターンの質問入力中だけ。管理者はいつでも直せる
      if (actor.role === "player") {
        if (g.ownerId !== actor.userId) throw new GameError("質問を入力できるのはオーナーだけです");
        if (g.phase !== "question") throw new GameError("今は質問を入力できません");
      } else {
        requireAdmin(actor);
      }
      const text = typeof cmd.text === "string" ? cmd.text.trim() : "";
      if (!text) throw new GameError("質問を入力してください");
      if (text.length > MAX_QUESTION_LENGTH) throw new GameError(`質問は${MAX_QUESTION_LENGTH}文字以内にしてください`);
      g.question = text;
      if (actor.role === "player") {
        g.questionSubmitted = true;
        return `少数決のオーナーが質問を送信（運営の確認待ち）：「${text}」`;
      }
      return `少数決の質問を「${text}」に設定`;
    }

    requireAdmin(actor);
    switch (cmd.type) {
      case "game3/setOwner": {
        if (cmd.userId !== null && !draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
        g.ownerId = cmd.userId;
        return cmd.userId === null ? "少数決のオーナーを解除" : `少数決のオーナーを ${userName(draft, cmd.userId)} に設定`;
      }
      case "game3/randomOwner": {
        // 勝ち残りの人（途中退室中を除く）から選ぶ（いなければ全員から）。続けて同じ人にならないよう、今のオーナーは除く
        if (g.phase === "question" || g.phase === "voting" || g.phase === "closed") throw new GameError("ターンの途中ではオーナーを変えられません。結果の発表後に選んでください");
        const active = draft.userOrder.filter((id) => draft.users[id]?.status === "active" && !draft.users[id]?.left);
        const pool = (active.length > 0 ? active : draft.userOrder).filter((id) => id !== g.ownerId);
        if (pool.length === 0) throw new GameError("オーナーに選べる人がいません");
        g.ownerId = pool[Math.floor(Math.random() * pool.length)]!;
        return `少数決のオーナーをランダムに ${userName(draft, g.ownerId)} に決定`;
      }
      case "game3/startTurn": {
        const blocked = startBlockedReason(draft);
        if (blocked) throw new GameError(blocked);
        if (g.ownerId === null) throw new GameError("先にオーナーを選んでください");
        g.turn += 1;
        g.revote = false;
        g.revotesUsed = 0;
        g.questionSubmitted = false;
        g.question = "";
        g.answers = {};
        g.phase = "question";
        return `少数決 ターン${g.turn} を開始（質問の入力待ち）`;
      }
      case "game3/openVoting":
        if (g.phase !== "question") throw new GameError("質問の入力中ではありません");
        if (!g.question) throw new GameError("質問がまだ入力されていません");
        g.phase = "voting";
        return `少数決 ターン${g.turn} の質問を承認し、投票を開始：「${g.question}」`;
      case "game3/setMaxRevotes":
        if (!Number.isInteger(cmd.count) || cmd.count < 0 || cmd.count > 20) throw new GameError("再投票の回数は0〜20で指定してください");
        g.maxRevotes = cmd.count;
        return `少数決の再投票の回数を、${cmd.count === 0 ? "無制限（最後の1人まで）" : `1ターンにつき ${cmd.count} 回まで`}に設定${g.turn > 0 ? `（ターン${g.turn}から適用）` : ""}`;
      case "game3/close":
        if (g.phase !== "voting") throw new GameError("投票中ではありません");
        g.phase = "closed";
        return `少数決 ターン${g.turn} の投票を締め切り`;
      case "game3/reveal": {
        if (g.phase !== "closed") throw new GameError("先に投票を締め切ってください");
        const j = judge(draft);
        for (const id of j.eliminatedIds) {
          const user = draft.users[id]!;
          user.status = "eliminated";
          user.eliminatedIn = "game3";
        }
        const { yes, no, majority } = j;
        g.results.push({ turn: g.turn, revote: g.revote, question: g.question, yes, no, majority, eliminated: j.eliminatedIds, noAnswer: j.noAnswerIds, answers: { ...g.answers } });
        g.phase = "result";
        // 最後の1人が決まったら、少数決を終了する（新しいターンは始められない）
        const survivors = draft.userOrder.filter((id) => draft.users[id]?.status === "active");
        let ended = "";
        if (majority !== null && survivors.length === GAME3_END_THRESHOLD) {
          g.survivors = survivors;
          g.settled = true;
          g.phase = "finished";
          ended = `。最後の1人（${userName(draft, survivors[0]!)}）が決まり、少数決を終了`;
        }
        const noAnswerText = j.noAnswerIds.length > 0 ? `（うち投票しなかった ${j.noAnswerIds.length} 人）` : "";
        return majority === null
          ? `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no}。${j.voidReason}のため無効（誰も敗退しない）`
          : `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no}。多数派（${ANSWER_LABEL[majority]}）と投票しなかった人の ${j.eliminatedIds.length} 人が敗退${noAnswerText}${ended}`;
      }
      case "game3/revote": {
        const last = g.results.at(-1);
        if (g.phase !== "result" || !last || last.turn !== g.turn) throw new GameError("結果の発表後に再投票できます");
        if (last.majority !== null) throw new GameError("このターンは有効なので、再投票はできません");
        if (g.maxRevotes > 0 && g.revotesUsed >= g.maxRevotes) throw new GameError(`再投票は1ターンにつき ${g.maxRevotes} 回までです。次のターンで新しい質問にするか、再投票の回数を増やしてください`);
        g.revote = true;
        g.revotesUsed += 1;
        g.answers = {};
        g.phase = "voting";
        return `少数決 ターン${g.turn} の再投票（${g.revotesUsed}回目）を開始（ターン数には数えない）`;
      }
      case "game3/setPhase":
        g.phase = cmd.phase;
        if (cmd.phase !== "finished") g.settled = false;
        return `少数決のフェーズを ${cmd.phase} に変更`;
      case "game3/settle": {
        if (g.phase === "voting" || g.phase === "closed") throw new GameError("投票中のターンがあります。先に締め切って結果を発表してください");
        // 勝ち残りが0人になった場合も、空のまま確定できる
        if (!Array.isArray(cmd.survivors)) throw new GameError("勝ち残った人を選んでください");
        for (const id of cmd.survivors) {
          if (!draft.users[id]) throw new GameError(`ユーザー「${id}」は存在しません`);
        }
        const survivors = new Set(cmd.survivors);
        for (const id of draft.userOrder) {
          const user = draft.users[id]!;
          if (survivors.has(id)) {
            if (user.status !== "active") {
              user.status = "active";
              user.eliminatedIn = null;
            }
          } else if (user.status === "active") {
            user.status = "eliminated";
            user.eliminatedIn = "game3";
          }
        }
        g.survivors = draft.userOrder.filter((id) => survivors.has(id));
        g.settled = true;
        g.phase = "finished";
        return g.survivors.length === 0
          ? "少数決を終了し、勝ち残りなし（0人）で確定"
          : `少数決を終了し、勝ち残りを確定：${g.survivors.map((id) => userName(draft, id)).join("、")}`;
      }
    }
  },

  playerView(state, userId) {
    const g = state.game3;
    const isOwner = g.ownerId === userId;
    const r = currentResult(state);
    return {
      screen: "game3",
      phase: g.phase,
      turn: g.turn,
      ownerName: g.ownerId === null ? null : userName(state, g.ownerId),
      isOwner,
      revote: g.revote,
      activeCount: activeCount(state),
      mustAnswer: state.users[userId]?.status === "active" && !state.users[userId]?.left,
      excluded: !!state.users[userId]?.left,
      questionPending: isOwner && g.phase === "question" && g.questionSubmitted,
      question: questionIsPublic(g.phase) || isOwner ? g.question || null : null,
      myAnswer: g.answers[userId] ?? null,
      canAnswer: g.phase === "voting",
      progress: progress(state),
      result: r ? resultView(state, r) : null,
      myOutcome: r ? myOutcome(userId, r) : null,
      survivorNames: survivorNames(state),
      mySurvival: survivorNames(state) === null ? null : g.survivors.includes(userId) ? "survivor" : "eliminated",
    };
  },

  screenView(state) {
    const g = state.game3;
    const r = currentResult(state);
    return {
      screen: "game3",
      phase: g.phase,
      turn: g.turn,
      ownerName: g.ownerId === null ? null : userName(state, g.ownerId),
      revote: g.revote,
      activeCount: activeCount(state),
      history: g.results.map((r) => resultView(state, r)),
      question: questionIsPublic(g.phase) ? g.question || null : null,
      progress: progress(state),
      result: r ? resultView(state, r) : null,
      survivorNames: survivorNames(state),
    };
  },

  adminView(state) {
    const g = state.game3;
    const { yes, no } = count(state);
    return {
      phase: g.phase,
      turn: g.turn,
      ownerId: g.ownerId,
      revote: g.revote,
      canRevote: canRevote(state),
      revotesUsed: g.revotesUsed,
      maxRevotes: g.maxRevotes,
      questionSubmitted: g.questionSubmitted,
      preview: g.phase === "closed" ? judge(state) : null,
      startBlockedReason: startBlockedReason(state),
      activeCount: activeCount(state),
      question: g.question,
      yes,
      no,
      answers: state.userOrder.map((id) => ({
        id,
        name: userName(state, id),
        active: state.users[id]?.status === "active",
        left: !!state.users[id]?.left,
        answer: g.answers[id] ?? null,
      })),
      history: g.results.map((r) => resultView(state, r)),
      survivors: g.survivors,
      settled: g.settled,
    };
  },
};
