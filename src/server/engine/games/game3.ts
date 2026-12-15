// ゲーム3：少数決
// 参加者は敗退した人も含めた全ユーザー（オーナーも投票する）。オーナー（1名）が出す Yes / No の質問に答え、少数派が勝ち。
// 勝ち残り（有効なユーザー）は投票が必須：多数派になるか、投票しなかったら、発表の時点で敗退する。
// 敗退者の投票は任意。敗退者の票も多数・少数の判定に数えるが、敗退者は復活しない。
// 同数・片方が0票のターンは無効で、誰も敗退しない（投票しなかった人も）
import type {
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
import { isVoidTally, voidReason } from "../../../shared/games/game3";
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
}

export function createGame3State(): Game3State {
  return { phase: "setup", turn: 0, ownerId: null, question: "", answers: {}, results: [], survivors: [], settled: false, revote: false };
}

const MAX_QUESTION_LENGTH = 200;
const ANSWER_LABEL = { yes: "Yes", no: "No" } as const;

/** 投票できる人（敗退者とオーナーを含む全ユーザー） */
function voterIds(state: RootState): UserId[] {
  return state.userOrder;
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
  const active = ids.filter((id) => state.users[id]?.status === "active");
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

/** 再投票を始められるか：今のターンの結果が無効で、そのターンでまだ再投票していない */
function canRevote(state: RootState): boolean {
  const g = state.game3;
  const last = g.results.at(-1);
  return g.phase === "result" && !!last && last.turn === g.turn && last.majority === null && !g.revote;
}

export const game3: GameModule<Game3Command, Game3PlayerView, Game3ScreenView, Game3AdminView> = {
  handle(draft, actor, cmd) {
    const g = draft.game3;

    if (cmd.type === "game3/answer") {
      const voter = requirePlayer(actor);
      if (draft.screen !== "game3") throw new GameError("今は少数決の時間ではありません");
      if (g.phase !== "voting") throw new GameError("今は投票できません");
      if (cmd.answer !== "yes" && cmd.answer !== "no") throw new GameError("Yes か No で答えてください");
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
        // 勝ち残りの人から選ぶ（いなければ全員から）。続けて同じ人にならないよう、今のオーナーは除く
        const active = draft.userOrder.filter((id) => draft.users[id]?.status === "active");
        const pool = (active.length > 0 ? active : draft.userOrder).filter((id) => id !== g.ownerId);
        if (pool.length === 0) throw new GameError("オーナーに選べる人がいません");
        g.ownerId = pool[Math.floor(Math.random() * pool.length)]!;
        return `少数決のオーナーをランダムに ${userName(draft, g.ownerId)} に決定`;
      }
      case "game3/startTurn": {
        if (g.phase === "voting" || g.phase === "closed") throw new GameError("投票中のターンがあります。先に締め切って結果を発表してください");
        if (g.ownerId === null) throw new GameError("先にオーナーを選んでください");
        g.turn += 1;
        g.revote = false;
        g.question = "";
        g.answers = {};
        g.phase = "question";
        return `少数決 ターン${g.turn} を開始（質問の入力待ち）`;
      }
      case "game3/openVoting":
        if (g.phase !== "question") throw new GameError("質問の入力中ではありません");
        if (!g.question) throw new GameError("質問がまだ入力されていません");
        g.phase = "voting";
        return `少数決 ターン${g.turn} の投票を開始`;
      case "game3/close":
        if (g.phase !== "voting") throw new GameError("投票中ではありません");
        g.phase = "closed";
        return `少数決 ターン${g.turn} の投票を締め切り`;
      case "game3/reveal": {
        if (g.phase !== "closed") throw new GameError("先に投票を締め切ってください");
        const { yes, no } = count(draft);
        // 同数、または片方が0票（少数派がいない）なら、そのターンは無効で誰も敗退しない
        const majority: Game3Answer | null = isVoidTally(yes, no) ? null : yes > no ? "yes" : "no";
        const eliminated: UserId[] = [];
        const noAnswer: UserId[] = [];
        // 無効なターンでは誰も敗退しない（投票しなかった人も）
        if (majority !== null) {
          for (const id of voterIds(draft)) {
            const user = draft.users[id]!;
            // 敗退者は多数派でも投票しなくても結果は変わらない（復活もしない）
            if (user.status !== "active") continue;
            const answer = g.answers[id];
            if (answer === majority || !answer) {
              user.status = "eliminated";
              user.eliminatedIn = "game3";
              eliminated.push(id);
              if (!answer) noAnswer.push(id);
            }
          }
        }
        g.results.push({ turn: g.turn, revote: g.revote, question: g.question, yes, no, majority, eliminated, noAnswer, answers: { ...g.answers } });
        g.phase = "result";
        const noAnswerText = noAnswer.length > 0 ? `（うち投票しなかった ${noAnswer.length} 人）` : "";
        return majority === null
          ? `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no}。${voidReason({ yes, no })}のため無効`
          : `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no}。多数派（${ANSWER_LABEL[majority]}）と投票しなかった人の ${eliminated.length} 人が敗退${noAnswerText}`;
      }
      case "game3/revote": {
        const last = g.results.at(-1);
        if (g.phase !== "result" || !last || last.turn !== g.turn) throw new GameError("結果の発表後に再投票できます");
        if (last.majority !== null) throw new GameError("このターンは有効なので、再投票はできません");
        if (g.revote) throw new GameError("再投票は1ターンにつき1回までです。次のターンに進んでください");
        g.revote = true;
        g.answers = {};
        g.phase = "voting";
        return `少数決 ターン${g.turn} の再投票を開始（ターン数には数えない）`;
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
      mustAnswer: state.users[userId]?.status === "active",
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
      activeCount: activeCount(state),
      question: g.question,
      yes,
      no,
      answers: voterIds(state).map((id) => ({
        id,
        name: userName(state, id),
        active: state.users[id]?.status === "active",
        answer: g.answers[id] ?? null,
      })),
      history: g.results.map((r) => resultView(state, r)),
      survivors: g.survivors,
    };
  },
};
