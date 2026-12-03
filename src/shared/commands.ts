// サーバーへ送る操作（コマンド）の一覧
// type は「分類/操作名」。分類ごとにサーバー側の担当モジュールへ振り分けられる
import type { FinalCommand } from "./final";
import type { ScreenId, UserId, UserStatus } from "./types";
import type { Game1Command } from "./games/game1";
import type { Game2Command } from "./games/game2";
import type { Game3Command } from "./games/game3";

export type UserCommand =
  /** ユーザーを作成する（作成時に自分のメダルを初期枚数ぶん持つ） */
  | { type: "user/create"; users: { id: UserId; name: string }[] }
  | { type: "user/delete"; userId: UserId }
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

export type AdminCommand =
  /** 直前の操作を取り消す */
  { type: "admin/undo" };

export type Command =
  | UserCommand
  | MedalCommand
  | FlowCommand
  | RuleCommand
  | FinalCommand
  | AdminCommand
  | Game1Command
  | Game2Command
  | Game3Command;

export type CommandType = Command["type"];
