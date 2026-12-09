// サーバーへ送る操作（コマンド）の一覧
// type は「分類/操作名」。分類ごとにサーバー側の担当モジュールへ振り分けられる
import type { FinalCommand } from "./final";
import type { GameId, ScreenId, UserId, UserStatus } from "./types";
import type { Game1Command } from "./games/game1";
import type { Game2Command } from "./games/game2";
import type { Game3Command } from "./games/game3";

export type UserCommand =
  /** ユーザーを作成する（作成時に自分のメダルを初期枚数ぶん持つ） */
  | { type: "user/create"; users: { id: UserId; name: string }[] }
  | { type: "user/delete"; userId: UserId }
  /**
   * プロフィール画像の番号を付け替える（null で削除）。
   * 画像のアップロード・削除（/api/avatar）を受けたサーバーが内部で使う。管理画面から直接は送らない
   */
  | { type: "user/setPhoto"; userId: UserId; photo: string | null }
  /** 敗退・復活を手動で切り替える */
  | { type: "user/setStatus"; userId: UserId; status: UserStatus };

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
  /** 保有枚数を直接書き換える */
  | { type: "medal/set"; holder: UserId; owner: UserId; count: number };

export type FlowCommand =
  /** 全員の画面を切り替える */
  { type: "flow/setScreen"; screen: ScreenId };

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
  /** 直前の操作を取り消す */
  { type: "admin/undo" };

export type Command =
  | UserCommand
  | MedalCommand
  | FlowCommand
  | RuleCommand
  | FinalCommand
  | ResetCommand
  | AdminCommand
  | Game1Command
  | Game2Command
  | Game3Command;

export type CommandType = Command["type"];
