// ゲーム1：英雄ゲーム の共有型（コマンドと画面データ）
// ※ 部屋の再編成（得票順で組み直す）はルールが未決定のため、まだコマンドを用意していない
import type { UserId } from "../types";

export type Game1RoomNo = 0 | 1 | 2;
/** 投票先ID → 票数 */
export type Game1VoteMap = Record<UserId, number>;
/**
 * setup = 準備中 / voting = 投票中 / result = 結果発表（締切後） / finished = 勝者確定
 * 進行は voting → result → voting … を繰り返す
 */
export type Game1Phase = "setup" | "voting" | "result" | "finished";

export type Game1Command =
  /** 全ユーザーを3部屋に自動で振り分ける */
  | { type: "game1/autoAssign" }
  /** 1人の部屋を手動で変更する（null で外す）。投票中なら、その人の投票と、その人への投票を取り消す */
  | { type: "game1/assign"; userId: UserId; room: Game1RoomNo | null }
  /** 配る票数を設定する（人ごとに違ってよい。次に変えるまで毎ターン同じ票数） */
  | { type: "game1/setBallots"; userIds: UserId[]; count: number }
  /** 配る票を from から to へ移す（管理者による票数の変更） */
  | { type: "game1/transferBallots"; from: UserId; to: UserId; count: number }
  /** 各部屋の勝者の人数を設定する（全部屋でちょうどこの人数でないと勝者を確定できない） */
  | { type: "game1/setWinnersPerRoom"; count: number }
  /** 次のターンの投票を始める */
  | { type: "game1/startTurn" }
  /** 投票を締め切り、このターンの得票を確定して結果発表にする */
  | { type: "game1/close" }
  /** プレイヤーの投票。自分の投票をまるごと置き換える（締切まで何度でも変更できる） */
  | { type: "game1/vote"; votes: Game1VoteMap }
  /** 累計得票を増減する（管理者による直接操作） */
  | { type: "game1/adjustVotes"; userId: UserId; delta: number }
  /** 累計得票を指定の値にする（管理者による直接操作） */
  | { type: "game1/setTotal"; userId: UserId; total: number }
  /** フェーズを直接変更する（操作を間違えたときの修正用） */
  | { type: "game1/setPhase"; phase: Game1Phase }
  /** 勝者を確定し、部屋にいるそれ以外のユーザーを敗退にする */
  | { type: "game1/settle"; winners: UserId[] };

/** 締め切ったターンまでの得票（全員に見せてよい情報） */
export interface Game1RankEntry {
  id: UserId;
  name: string;
  /** 直前に締め切ったターンの得票 */
  lastTurn: number;
  /** 累計得票（管理者の直接操作を含む） */
  total: number;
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
  myRoom: Game1RoomNo | null;
  myRoomName: string | null;
  /** 自分に配られた票数 */
  ballots: number;
  /** 今のターンの自分の投票 */
  myVotes: Game1VoteMap;
  /** 投票できる相手（同じ部屋の自分以外） */
  candidates: Game1Member[];
  /** 自分の部屋の投票済み人数（投票中のみ） */
  progress: Game1Progress | null;
  /** 自分の部屋の、締め切ったターンまでの得票（少ない順） */
  ranking: Game1RankEntry[];
  /** 各部屋の勝者の人数（0 は未設定） */
  winnersPerRoom: number;
  /** 勝者の確定後だけ入る。部屋に入っていない人は null */
  myResult: "winner" | "loser" | null;
}

export interface Game1ScreenRoom {
  no: Game1RoomNo;
  name: string;
  /** 締め切ったターンまでの得票（少ない順） */
  ranking: Game1RankEntry[];
  progress: Game1Progress | null;
}

export interface Game1ScreenView {
  screen: "game1";
  phase: Game1Phase;
  turn: number;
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
  /** 累計得票の少ない順 */
  members: Game1AdminMember[];
}

export interface Game1AdminView {
  phase: Game1Phase;
  turn: number;
  rooms: Game1AdminRoom[];
  winners: UserId[];
  winnersPerRoom: number;
}
