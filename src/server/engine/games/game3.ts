// ゲーム3：少数決
// 参加者は敗退した人も含めた全ユーザー。オーナー（1名）が出す Yes / No の質問に答え、少数派が勝ち。
// 有効なユーザーが多数派になると、その場で敗退する。敗退者の票も多数・少数の判定に数える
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
import type { UserId } from "../../../shared/types";
import { requireAdmin, requirePlayer } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import type { GameModule } from "./types";

/** 1ターンの結果（保存用。名前ではなくIDで持つ） */
export interface Game3TurnResult {
  turn: number;
  question: string;
  yes: number;
  no: number;
  majority: Game3Answer | null;
  /** このターンで敗退にしたユーザー */
  eliminated: UserId[];
  /** 発表時点の投票（自分の結果を出すために残す） */
  answers: Record<UserId, Game3Answer>;
}

export interface Game3State {
  phase: Game3Phase;
  turn: number;
  /** ターン数（0 は未設定） */
  totalTurns: number;
  ownerId: UserId | null;
  question: string;
  /** 今のターンの投票。ユーザーID → Yes / No */
  answers: Record<UserId, Game3Answer>;
  results: Game3TurnResult[];
}

export function createGame3State(): Game3State {
  return { phase: "setup", turn: 0, totalTurns: 0, ownerId: null, question: "", answers: {}, results: [] };
}

const MAX_QUESTION_LENGTH = 200;
const ANSWER_LABEL = { yes: "Yes", no: "No" } as const;

/** 投票できる人（敗退者を含む全ユーザー。オーナーを除く） */
function voterIds(state: RootState): UserId[] {
  return state.userOrder.filter((id) => id !== state.game3.ownerId);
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
  return { answered: ids.filter((id) => g.answers[id]).length, total: ids.length };
}

/** 質問を見せてよいか（投票が始まるまではオーナーと管理者だけが知っている） */
function questionIsPublic(phase: Game3Phase): boolean {
  return phase === "voting" || phase === "closed" || phase === "result" || phase === "finished";
}

function resultView(state: RootState, r: Game3TurnResult): Game3ResultView {
  return {
    turn: r.turn,
    question: r.question,
    yes: r.yes,
    no: r.no,
    majority: r.majority,
    eliminatedNames: r.eliminated.map((id) => userName(state, id)),
  };
}

/** 今のターンの結果（発表済みのときだけ） */
function currentResult(state: RootState): Game3TurnResult | null {
  const g = state.game3;
  if (g.phase !== "result" && g.phase !== "finished") return null;
  const last = g.results.at(-1);
  return last && last.turn === g.turn ? last : null;
}

function myOutcome(state: RootState, userId: UserId, r: Game3TurnResult): Game3MyOutcome {
  if (state.game3.ownerId === userId) return "owner";
  const mine = r.answers[userId];
  if (!mine) return "no_answer";
  if (r.majority === null) return "void";
  return mine === r.majority ? "majority" : "minority";
}

export const game3: GameModule<Game3Command, Game3PlayerView, Game3ScreenView, Game3AdminView> = {
  handle(draft, actor, cmd) {
    const g = draft.game3;

    if (cmd.type === "game3/answer") {
      const voter = requirePlayer(actor);
      if (draft.screen !== "game3") throw new GameError("今は少数決の時間ではありません");
      if (g.phase !== "voting") throw new GameError("今は投票できません");
      if (g.ownerId === voter) throw new GameError("オーナーは投票できません");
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
        // オーナーは投票しないので、すでに入れていた票は取り消す
        if (cmd.userId !== null) delete g.answers[cmd.userId];
        return cmd.userId === null ? "少数決のオーナーを解除" : `少数決のオーナーを ${userName(draft, cmd.userId)} に設定`;
      }
      case "game3/setTotalTurns":
        if (!Number.isInteger(cmd.count) || cmd.count < 1) throw new GameError("ターン数は1以上の整数で指定してください");
        g.totalTurns = cmd.count;
        return `少数決のターン数を ${cmd.count} に設定`;
      case "game3/startTurn": {
        if (g.phase === "voting" || g.phase === "closed") throw new GameError("投票中のターンがあります。先に締め切って結果を発表してください");
        if (g.ownerId === null) throw new GameError("先にオーナーを選んでください");
        if (g.totalTurns > 0 && g.turn >= g.totalTurns) {
          throw new GameError(`設定したターン数（${g.totalTurns}）に達しています。続ける場合はターン数を増やしてください`);
        }
        g.turn += 1;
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
        const majority: Game3Answer | null = yes === no ? null : yes > no ? "yes" : "no";
        const eliminated: UserId[] = [];
        if (majority !== null) {
          for (const id of voterIds(draft)) {
            const user = draft.users[id]!;
            // 敗退者が多数派でも結果は変わらない（復活もしない）
            if (g.answers[id] === majority && user.status === "active") {
              user.status = "eliminated";
              user.eliminatedIn = "game3";
              eliminated.push(id);
            }
          }
        }
        g.results.push({ turn: g.turn, question: g.question, yes, no, majority, eliminated, answers: { ...g.answers } });
        g.phase = "result";
        return majority === null
          ? `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no} の同数のため無効`
          : `少数決 ターン${g.turn} の結果：Yes ${yes} / No ${no}。多数派（${ANSWER_LABEL[majority]}）の ${eliminated.length} 人が敗退`;
      }
      case "game3/setPhase":
        g.phase = cmd.phase;
        return `少数決のフェーズを ${cmd.phase} に変更`;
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
      totalTurns: g.totalTurns,
      ownerName: g.ownerId === null ? null : userName(state, g.ownerId),
      isOwner,
      question: questionIsPublic(g.phase) || isOwner ? g.question || null : null,
      myAnswer: g.answers[userId] ?? null,
      canAnswer: g.phase === "voting" && !isOwner,
      progress: progress(state),
      result: r ? resultView(state, r) : null,
      myOutcome: r ? myOutcome(state, userId, r) : null,
    };
  },

  screenView(state) {
    const g = state.game3;
    const r = currentResult(state);
    return {
      screen: "game3",
      phase: g.phase,
      turn: g.turn,
      totalTurns: g.totalTurns,
      ownerName: g.ownerId === null ? null : userName(state, g.ownerId),
      question: questionIsPublic(g.phase) ? g.question || null : null,
      progress: progress(state),
      result: r ? resultView(state, r) : null,
    };
  },

  adminView(state) {
    const g = state.game3;
    const { yes, no } = count(state);
    return {
      phase: g.phase,
      turn: g.turn,
      totalTurns: g.totalTurns,
      ownerId: g.ownerId,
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
    };
  },
};
