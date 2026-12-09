// WebSocket でやり取りするメッセージ
//
// 接続URL: /ws?role=player&id=<ユーザーID>
//          /ws?role=admin&key=<ADMIN_KEY>&operator=<操作者の名前>
//          /ws?role=screen&key=<SCREEN_KEY または ADMIN_KEY>
import type { Command } from "./commands";
import type { View } from "./views";

/** クライアント → サーバー */
export type ClientMessage =
  | { type: "command"; command: Command; requestId?: string }
  | { type: "ping" };

/** サーバー → クライアント */
export type ServerMessage =
  /** 状態が変わるたびに、その接続の役割に合わせたデータを丸ごと送る */
  | { type: "view"; view: View }
  /** コマンドが失敗したとき */
  | { type: "error"; message: string; requestId?: string }
  /** 接続を受け付けられないとき（不明なIDなど）。この後切断される */
  | { type: "rejected"; reason: "unknown_user" | "bad_key" | "bad_role" | "deleted" }
  | { type: "pong" };
