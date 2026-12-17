// サーバーへ送る操作（コマンド）の一覧
// type は「分類/操作名」。分類ごとにサーバー側の担当モジュールへ振り分けられる
import type { MoneyFormat } from "./money";
import type { ScoringSettings } from "./scoring";
import type { FinalCommand } from "./final";
import type { GameId, ScreenId, UserId, UserStatus } from "./types";
import type { MedalItem } from "./views";
import type { Game1Command } from "./games/game1";
import type { Game2Command } from "./games/game2";
import type { Game3Command } from "./games/game3";

export type UserCommand =
  /**
   * 参加者を登録する（登録時に自分のメダルを初期枚数ぶん持つ）。
   * loginId はログインに使う ID（運営が決める。本人以外には見せない）。
   * id は内部の識別子（省略すると自動で付ける。画面には出さない）。表示名を変えても、メダル・投票・取引の記録はこの id で残る
   */
  | { type: "user/create"; users: { id?: UserId; name: string; loginId?: string }[] }
  | { type: "user/delete"; userId: UserId }
  /** 表示名を変える */
  | { type: "user/rename"; userId: UserId; name: string }
  /**
   * まとめて追加（表示名と ID の一覧）。表示名が登録済みの人は ID を設定・変更し、それ以外は新しく登録する。
   * 1行でも問題があれば何も反映しない
   */
  | { type: "user/import"; rows: { name: string; loginId: string }[] }
  /** ログインに使う ID を設定・変更する。変更すると、その人のログイン状態はすべて無効になる */
  | { type: "user/setLoginId"; userId: UserId; loginId: string }
  /** その人のログイン状態をすべて無効にする（ID は変えない） */
  | { type: "user/revokeSessions"; userId: UserId }
  /** 敗退・復活を手動で切り替える */
  | { type: "user/setStatus"; userId: UserId; status: UserStatus }
  /** 途中退室を設定・解除する（敗退にはしない。敗退にする場合は別に操作する） */
  | { type: "user/setLeft"; userId: UserId; left: boolean };

export type MedalCommand =
  /** 初期枚数を設定する（以降に作成するユーザーに適用） */
  | { type: "medal/setInitialCount"; count: number }
  /** 全員のメダルを「自分のメダル × 初期枚数」だけの状態に戻す */
  | { type: "medal/resetAll" }
  /** holder→to へ、owner のメダルを count 枚移動する */
  | { type: "medal/transfer"; from: UserId; to: UserId; owner: UserId; count: number }
  /** 2人の間で同時に移動する（交換） */
  | {
      type: "medal/exchange";
      a: UserId;
      b: UserId;
      aGives: { owner: UserId; count: number };
      bGives: { owner: UserId; count: number };
    }
  /**
   * 紙のチケットの取引を反映する（1回の確定で全部を反映し、1つでも足りなければ何も反映しない）。
   * a → b に aGives、b → a に bGives を移動する（片方だけなら譲渡、両方なら交換）。複数名義をまとめて指定できる。
   * 密輸ゲームの進行中は受け付けない。運営が例外として通すときだけ exception: true
   */
  | { type: "medal/trade"; a: UserId; b: UserId; aGives: MedalItem[]; bGives: MedalItem[]; note?: string; exception?: boolean }
  /** holder の保有メダルを消費する（公式アイテムとの交換など。消費したメダルはなくなり、得点の対象外になる） */
  | { type: "medal/consume"; holder: UserId; items: MedalItem[]; note?: string; exception?: boolean }
  /** メダル取引を締め切る／再開する（最終集計の前に締め切る。最終集計の後は再開できない） */
  | { type: "medal/setTradingClosed"; closed: boolean }
  /** 取引・消費の記録を1件取り消す（逆向きに移動し直す。今の保有枚数が足りなければ取り消せない） */
  | { type: "medal/revertTrade"; id: number }
  /** 保有枚数を直接書き換える */
  | { type: "medal/set"; holder: UserId; owner: UserId; count: number }
  /** 今のメダルランキングを公開する（中継画面には、公開した時点の順位だけを出す） */
  | { type: "medal/publishRanking" }
  /** 公開したランキングを非公開に戻す */
  | { type: "medal/unpublishRanking" };

export type DisplayCommand =
  /** 金額の表示形式（単位・区切り方）を変える。金額の値と計算は変えない */
  { type: "display/setMoney"; format: MoneyFormat };

export type ScoringCommand =
  /** 得点のルールを変える（固定中は変更できない） */
  | { type: "scoring/set"; settings: Omit<ScoringSettings, "locked"> }
  /** 得点のルールを本番用に固定する／固定を解除する */
  | { type: "scoring/lock"; locked: boolean };

export type FlowCommand =
  /** 全員の画面を切り替える */
  | { type: "flow/setScreen"; screen: ScreenId }
  /**
   * タイマーを始める（seconds 秒。label は「投票締切まで」などの表示名）。
   * 残り時間の表示は各画面で計算する。0 になっても自動では締め切らない（締切は運営が操作する）
   */
  | { type: "flow/timerStart"; seconds: number; label: string }
  /** タイマーを一時停止する */
  | { type: "flow/timerPause" }
  /** 一時停止したタイマーを再開する */
  | { type: "flow/timerResume" }
  /** タイマーを延長する（動いていても止まっていてもよい。負の値で短縮） */
  | { type: "flow/timerExtend"; seconds: number }
  /** タイマーを消す */
  | { type: "flow/timerClear" }
  /** 待機・休憩・移動の案内を出す（中継画面・参加者の待機画面に表示する） */
  | { type: "flow/setNotice"; notice: NoticeInput }
  /** 案内を消す */
  | { type: "flow/clearNotice" };

/** 待機・休憩・移動の案内（管理者が入力する） */
export interface NoticeInput {
  /** waiting = 待機 / break = 休憩 / move = 移動 */
  kind: "waiting" | "break" | "move";
  /** 大きく出す見出し（例：昼食休憩） */
  title: string;
  /** 補足（例：13:30 までに会議室Bへ移動してください） */
  body: string;
  /** 次のゲーム（例：密輸ゲーム）。空なら出さない */
  next: string;
  /** 次の開始予定（例：13:30）。空なら出さない */
  startAt: string;
}

export type RuleCommand =
  /** ルールの文章を書き換える */
  | { type: "rules/set"; screen: ScreenId; title: string; body: string }
  /** ルールの文章を初期値に戻す */
  | { type: "rules/reset"; screen: ScreenId };

/**
 * リセット（管理者のみ）。データは保存先から削除し、取り消し用の履歴も消すので、取り消しはできない
 */
export type ResetCommand =
  /** 1つのゲームのデータを初期状態に戻す（敗退・有効の状態は変えない） */
  | { type: "reset/game"; game: GameId }
  /** 操作ログを消す */
  | { type: "reset/logs" }
  /** 全ユーザーを削除する（メダル・全ゲーム・最終結果のデータも消す。ルール・初期枚数・操作ログは残す） */
  | { type: "reset/users" }
  /** すべてのデータと設定を消して、最初の状態に戻す */
  | { type: "reset/all" };

export type AdminCommand =
  /**
   * 直前の操作を取り消す。
   * expectSeq には、画面で確認した「取り消す対象」の操作ログの番号を入れる。
   * その間に別の管理者が操作して対象が変わっていたら、取り消さずにエラーにする
   */
  { type: "admin/undo"; expectSeq?: number };

export type Command =
  | UserCommand
  | MedalCommand
  | FlowCommand
  | RuleCommand
  | ScoringCommand
  | DisplayCommand
  | FinalCommand
  | ResetCommand
  | AdminCommand
  | Game1Command
  | Game2Command
  | Game3Command;

export type CommandType = Command["type"];

/**
 * 同じ内容で続けて送ってよい管理者の操作（＋1 のように、意図して繰り返すもの）
 * それ以外の操作は、同じ内容が2秒以内に続けて届いたら二重処理として止める
 */
export const REPEATABLE_COMMANDS: ReadonlySet<Command["type"]> = new Set<Command["type"]>(["game1/adjustVotes", "medal/set", "game1/setTotal", "flow/timerExtend"]);

/** 同じ管理者操作の二重処理とみなす間隔（ms） */
export const DUPLICATE_WINDOW = 2000;
