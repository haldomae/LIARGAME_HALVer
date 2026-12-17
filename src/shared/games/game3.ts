// ゲーム3：少数決 の共有型（コマンドと画面データ）
import type { UserId } from "../types";

export type Game3Answer = "yes" | "no";

/**
 * setup = 準備中 / question = オーナーが質問を入力中 / voting = 投票中
 * closed = 投票完了（締切。結果はまだ見せない） / result = 投票結果 / finished = 終了（勝ち残った人を確定）
 * 進行は question → voting → closed → result を繰り返す
 */
export type Game3Phase = "setup" | "question" | "voting" | "closed" | "result" | "finished";

export type Game3Command =
  /** オーナー（質問を出す人。1名）を決める。null で解除 */
  | { type: "game3/setOwner"; userId: UserId | null }
  /** オーナーを勝ち残りの人からランダムに選ぶ（今のオーナー以外から） */
  | { type: "game3/randomOwner" }
  /** 次のターンを始める（質問と投票をリセットし、オーナーの質問入力を待つ） */
  | { type: "game3/startTurn" }
  /**
   * 質問を入力する。オーナーは質問の入力中だけ（送ると運営の確認待ちになる）、管理者はいつでも修正できる。
   * 承認（投票の開始）までは、質問を他の参加者・中継画面に送らない
   */
  | { type: "game3/setQuestion"; text: string }
  /** 質問を承認して投票を始める */
  | { type: "game3/openVoting" }
  /** 1ターンに再投票できる回数を設定する（0 = 無制限。初期値は無制限で、最後の1人まで続ける） */
  | { type: "game3/setMaxRevotes"; count: number }
  /** プレイヤーの投票（オーナーも投票できる。締切までは変更できる） */
  | { type: "game3/answer"; answer: Game3Answer }
  /** 投票を締め切る（投票完了。結果はまだ見せない） */
  | { type: "game3/close" }
  /**
   * 投票結果を発表する。勝ち残り（有効）のうち、多数派に入れた人と投票しなかった人を敗退にする
   * 同数・片方が0票ならそのターンは無効で、誰も敗退しない（投票しなかった人も）
   * 敗退者の投票は任意。票は判定に数えるが、敗退者は復活しない
   */
  | { type: "game3/reveal" }
  /**
   * 無効になったターンの再投票を始める（同じ質問で投票をやり直す。ターン数には数えない）
   * 1ターンにつき設定した回数まで。それでも無効なら、そのターンは敗退者なしで終わる（次のターンで新しい質問にする）
   */
  | { type: "game3/revote" }
  /** フェーズを直接変更する（操作を間違えたときの修正用） */
  | { type: "game3/setPhase"; phase: Game3Phase }
  /**
   * ゲームを終え、勝ち残った人を確定する。選んだ人は有効（敗退していれば復活）、それ以外の有効な人は敗退にする
   * 確定し直すこともできる（選び直した内容で同じ処理をやり直す）。勝ち残りが0人のときは空で確定する
   */
  | { type: "game3/settle"; survivors: UserId[] };

/** 投票の進み具合（誰が投票したかは含めない） */
export interface Game3Progress {
  /** 勝ち残り（投票が必須）のうち投票した人数 */
  answered: number;
  /** 勝ち残り（投票が必須）の人数 */
  total: number;
  /** 敗退者（投票は任意）のうち投票した人数 */
  optional: number;
}

/** 1ターンの結果（発表後は全員に見せてよい情報） */
export interface Game3ResultView {
  turn: number;
  /** 再投票の結果か */
  revote: boolean;
  question: string;
  yes: number;
  no: number;
  /** 多数派。同数、または片方が0票でそのターンが無効なら null */
  majority: Game3Answer | null;
  /** このターンで敗退した人の名前（多数派・投票しなかった人の両方） */
  eliminatedNames: string[];
  /** そのうち、投票しなかったために敗退した人の名前 */
  noAnswerNames: string[];
}

/**
 * プレイヤーから見た自分の結果
 * minority = 少数派（勝ち） / majority = 多数派（負け） / void = 同数で無効
 * no_answer = 投票しなかった
 */
export type Game3MyOutcome = "minority" | "majority" | "void" | "no_answer";

export interface Game3PlayerView {
  screen: "game3";
  phase: Game3Phase;
  turn: number;
  /** 今の投票が再投票か */
  revote: boolean;
  /** 勝ち残り（有効）の人数 */
  activeCount: number;
  /** 自分の投票が必須か（勝ち残りは必須。敗退者は任意。途中退室中は対象外） */
  mustAnswer: boolean;
  /** 途中退室中で投票の対象外か */
  excluded: boolean;
  /** オーナーが送った質問が、運営の確認待ちか（オーナー本人にだけ true になりうる） */
  questionPending: boolean;
  ownerName: string | null;
  isOwner: boolean;
  /** 質問。投票が始まるまではオーナーにだけ送る */
  question: string | null;
  /** 自分の投票（他人の投票は送らない） */
  myAnswer: Game3Answer | null;
  canAnswer: boolean;
  /** 投票中・投票完了のとき、投票した人数 */
  progress: Game3Progress | null;
  /** 結果発表後だけ入る */
  result: Game3ResultView | null;
  myOutcome: Game3MyOutcome | null;
  /** 勝ち残った人（確定後だけ入る） */
  survivorNames: string[] | null;
  /** 確定後の自分の結果。survivor = 勝ち残り / eliminated = 敗退 */
  mySurvival: "survivor" | "eliminated" | null;
}

export interface Game3ScreenView {
  screen: "game3";
  phase: Game3Phase;
  turn: number;
  /** 今の投票が再投票か */
  revote: boolean;
  /** 勝ち残り（有効）の人数 */
  activeCount: number;
  /** 発表済みの結果（古い順。前のターンの結果を見せるため） */
  history: Game3ResultView[];
  ownerName: string | null;
  /** 質問。投票が始まってから見せる */
  question: string | null;
  progress: Game3Progress | null;
  result: Game3ResultView | null;
  /** 勝ち残った人（確定後だけ入る） */
  survivorNames: string[] | null;
}

export interface Game3AdminAnswerRow {
  id: UserId;
  name: string;
  active: boolean;
  /** 途中退室 */
  left: boolean;
  answer: Game3Answer | null;
}

/** 締切後・発表前の自動判定（管理者だけに見せる） */
export interface Game3Preview {
  yes: number;
  no: number;
  majority: Game3Answer | null;
  /** 無効になる理由（有効なら null） */
  voidReason: string | null;
  /** 発表すると敗退する人（多数派・投票しなかった勝ち残り） */
  eliminatedIds: UserId[];
  /** そのうち投票しなかった人 */
  noAnswerIds: UserId[];
  /** 発表した後の勝ち残りの人数 */
  survivorsAfter: number;
}

export interface Game3AdminView {
  phase: Game3Phase;
  turn: number;
  /** 今の投票が再投票か */
  revote: boolean;
  /** 再投票を始められるか（今のターンの結果が無効で、再投票の回数が残っている） */
  canRevote: boolean;
  /** このターンで行った再投票の回数 */
  revotesUsed: number;
  /** 1ターンに再投票できる回数（0 = 無制限） */
  maxRevotes: number;
  /** オーナーが質問を送ったか（運営の確認待ち） */
  questionSubmitted: boolean;
  /** 締切後・発表前の自動判定（締切のときだけ） */
  preview: Game3Preview | null;
  /** 新しいターンを始められない理由（始められるなら null） */
  startBlockedReason: string | null;
  /** 勝ち残り（有効）の人数 */
  activeCount: number;
  ownerId: UserId | null;
  question: string;
  /** 締切前の途中経過も含めて、管理者だけに見せる */
  yes: number;
  no: number;
  answers: Game3AdminAnswerRow[];
  history: Game3ResultView[];
  /** 確定した勝ち残りの人（未確定なら空） */
  survivors: UserId[];
  /** 勝ち残りを確定したか（少数決の終了） */
  settled: boolean;
}

/**
 * 票数だけで無効か（同数、または片方が0票。少数派がいないため）
 * サーバーの判定と、画面に出す理由の両方で使う。勝ち残りが0人になる場合の無効は、サーバーが別に判定する
 */
export function isVoidTally(yes: number, no: number): boolean {
  return yes === no || yes === 0 || no === 0;
}

/** 勝ち残りがこの人数になったら、少数決を自動で終了する（最後の1人） */
export const GAME3_END_THRESHOLD = 1;

/** 無効になった理由（画面表示用）。票数では有効でも、勝ち残りが0人になるなら「勝ち残りが0人」 */
export function voidReason(r: { yes: number; no: number; majority?: Game3Answer | null }): string {
  if (r.yes === r.no) return "同数";
  if (r.yes === 0 || r.no === 0) return "片方が0票";
  return "勝ち残りが0人";
}
