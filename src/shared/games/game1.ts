// ゲーム1：英雄ゲーム の共有型（コマンドと画面データ）
// ※ 部屋の再編成（得票順で組み直す）はルールが未決定のため、まだコマンドを用意していない
import type { UserId } from "../types";

export type Game1RoomNo = 0 | 1 | 2;
/** 基本の投票権（管理者が人ごとに設定していない人に配る票数） */
export const GAME1_DEFAULT_BALLOTS = 15;
/** 投票先ID → 票数 */
export type Game1VoteMap = Record<UserId, number>;
/**
 * setup = 準備中 / voting = 投票中 / result = 結果発表（締切後） / finished = 勝者確定
 * 進行は voting → result → voting … を繰り返す。
 * 勝者の確定（finished）の後、管理者が「発表」するまでは、勝者を参加者・投影用画面に送らない
 */
export type Game1Phase = "setup" | "voting" | "result" | "finished";

export type Game1Command =
  /** 全ユーザーを3部屋に自動で振り分ける */
  | { type: "game1/autoAssign" }
  /** 1人の部屋を手動で変更する（null で外す）。投票中なら、その人の投票と、その人への投票を取り消す */
  | { type: "game1/assign"; userId: UserId; room: Game1RoomNo | null }
  /** 配る票数を設定する（人ごとに違ってよい。次に変えるまで毎ターン同じ票数） */
  | { type: "game1/setBallots"; userIds: UserId[]; count: number }
  /**
   * 投票権（毎ターン配る票）を from から to へ譲渡する（管理者の操作）。譲渡した分は次のターン以降も続く。
   * 投票中は、from がこのターンにまだ使っていない票だけ譲渡できる
   */
  | { type: "game1/transferBallots"; from: UserId; to: UserId; count: number }
  /**
   * 投票権の使い切りを設定する
   * true = 締切時に、使われていない票を同じ部屋の自分以外の人へ自動で均等に配る / false = 使われていない票は消える（持ち越さない）
   */
  | { type: "game1/setRequireAllBallots"; required: boolean }
  /** 各部屋の勝者の人数を設定する（全部屋でちょうどこの人数でないと勝者を確定できない） */
  | { type: "game1/setWinnersPerRoom"; count: number }
  /** ターン数を設定する（1以上。開始前に決める）。未設定（0）では投票を始められず、設定したターン数を超えても始められない */
  | { type: "game1/setTotalTurns"; count: number }
  /** 部屋の名前（使用教室）を変える。部屋0〜2の順に3つ */
  | { type: "game1/setRoomNames"; names: string[] }
  /** 次のターンの投票を始める */
  | { type: "game1/startTurn" }
  /** 投票を締め切り、このターンの得票を確定して結果発表にする */
  | { type: "game1/close" }
  /**
   * プレイヤーの投票。送った票に「追加」する（送った票は締切前でも変更できない）。
   * 配られた票（全員15票）のうち、まだ使っていない分だけ追加で投票できる
   */
  | { type: "game1/vote"; votes: Game1VoteMap }
  /** 累計得票を、別の人に譲渡する（管理者の操作。部屋が違う人へもできる。勝者の確定前だけ） */
  | { type: "game1/transferVotes"; from: UserId; to: UserId; count: number }
  /** 累計得票を増減する（管理者による直接操作） */
  | { type: "game1/adjustVotes"; userId: UserId; delta: number }
  /** 累計得票を指定の値にする（管理者による直接操作） */
  | { type: "game1/setTotal"; userId: UserId; total: number }
  /** フェーズを直接変更する（操作を間違えたときの修正用） */
  | { type: "game1/setPhase"; phase: Game1Phase }
  /**
   * 勝者を確定する（まだ発表しない）。発表前なら何度でも確定し直せる。
   * 参加者・投影用画面には、発表するまで勝者を送らない
   */
  | { type: "game1/settle"; winners: UserId[] }
  /** 確定した勝者を発表する。部屋にいるそれ以外のユーザーをこのとき敗退にする */
  | { type: "game1/announce" }
  /**
   * 発表を取り消し、「確定済み・未発表」に戻す。発表で敗退にした人を有効に戻す（メダルも有効に戻る）。
   * 次のゲームへ進んだ後（密輸ゲーム・少数決・最終結果の画面や操作）は取り消せない
   */
  | { type: "game1/cancelAnnounce" };

/** 締め切ったターンまでの得票（全員に見せてよい情報） */
export interface Game1RankEntry {
  /** 部屋の中での順位（累計得票の多い順。同数は同順位） */
  rank: number;
  id: UserId;
  name: string;
  /** 直前に締め切ったターンの得票 */
  lastTurn: number;
  /** 累計得票（管理者の直接操作を含む） */
  total: number;
  /** 勝者か。参加者・投影用画面では、発表するまで常に false */
  winner: boolean;
}

/** 部屋の投票の進み具合（誰が投票したかは含めない） */
export interface Game1Progress {
  voted: number;
  total: number;
}

export interface Game1Member {
  id: UserId;
  name: string;
}

export interface Game1PlayerView {
  screen: "game1";
  phase: Game1Phase;
  turn: number;
  /** ターン数（0 は未設定） */
  totalTurns: number;
  myRoom: Game1RoomNo | null;
  myRoomName: string | null;
  /** 自分に配られた票数 */
  ballots: number;
  /** 今のターンに自分が使った票数（投票先は送らない。スマホを見せて投票先を証明できないように） */
  used: number;
  /** 締め切ったときに自動で投票された票数（直前に締め切ったターン。なければ 0） */
  autoVoted: number;
  /** 今のターンに自分が投票したか（0票で送った場合も true） */
  voted: boolean;
  /** 投票できる相手（同じ部屋の自分以外） */
  candidates: Game1Member[];
  /** 自分の部屋の投票済み人数（投票中のみ） */
  progress: Game1Progress | null;
  /** 投票権の使い切り：true なら、締切時に残りの票を同じ部屋の人へ自動で均等に配る。false なら残りの票は消える */
  requireAllBallots: boolean;
  /** 自分の部屋の、締め切ったターンまでの得票（多い順） */
  ranking: Game1RankEntry[];
  /** 各部屋の勝者の人数（0 は未設定） */
  winnersPerRoom: number;
  /** 勝者を発表したか（確定していても、発表前は false） */
  announced: boolean;
  /** 勝者の発表後だけ入る。部屋に入っていない人は null */
  myResult: "winner" | "loser" | null;
}

export interface Game1ScreenRoom {
  no: Game1RoomNo;
  name: string;
  /** 締め切ったターンまでの得票（多い順） */
  ranking: Game1RankEntry[];
  progress: Game1Progress | null;
}

export interface Game1ScreenView {
  screen: "game1";
  phase: Game1Phase;
  turn: number;
  /** ターン数（0 は未設定） */
  totalTurns: number;
  /** 各部屋の勝者の人数（0 は未設定）。プレイヤーにも見せている情報 */
  winnersPerRoom: number;
  /** 勝者を発表したか（確定していても、発表前は false） */
  announced: boolean;
  rooms: Game1ScreenRoom[];
}

export interface Game1AdminMember extends Game1RankEntry {
  ballots: number;
  /** 今のターンに使った票数 */
  used: number;
  /** 今のターンに投票したか */
  voted: boolean;
  /** 今のターンの得票（締切前の途中経過。管理者だけに見せる） */
  currentReceived: number;
  /** 今のターンの投票内容 */
  votes: Game1VoteMap;
  /** 直接操作で足した票数 */
  adjustment: number;
}

export interface Game1AdminRoom {
  no: Game1RoomNo;
  name: string;
  /** 累計得票の多い順 */
  members: Game1AdminMember[];
  /**
   * 勝者の候補（得票上位から勝者の人数ぶん）。同票で境界が決まらないときは、境界より上の人だけを入れる
   * 勝者の人数が未設定（0）なら空
   */
  suggestedWinners: UserId[];
  /** 同票で勝ち残りの境界が決まらないとき、境界にいる同票の人（決まるときは空） */
  tiedAtBoundary: UserId[];
  /** tiedAtBoundary の中から勝者に選ぶ必要がある人数 */
  tiedSeats: number;
}

export interface Game1AdminView {
  phase: Game1Phase;
  turn: number;
  /** ターン数（0 は未設定） */
  totalTurns: number;
  /** 部屋の名前（使用教室。部屋0〜2の順） */
  roomNames: string[];
  rooms: Game1AdminRoom[];
  /** 確定した勝者（発表前を含む） */
  winners: UserId[];
  /** 勝者を発表したか */
  announced: boolean;
  /** 発表を取り消せない理由（取り消せるとき・発表前は null） */
  cancelBlockedReason: string | null;
  winnersPerRoom: number;
  /** 投票権をすべて使うことが必須か */
  requireAllBallots: boolean;
}
