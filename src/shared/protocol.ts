// WebSocket でやり取りするメッセージ
//
// 接続URL: /ws?role=player&token=<ログインで受け取ったトークン>   … パスワードで POST /api/login してから
//          （以前の /ws?role=player&id=<ユーザーID> は 2026-12-17 に廃止。IDだけでは入れない）
//          /ws?role=admin&key=<ADMIN_KEY>&operator=<操作者の名前>
//          /ws?role=screen                    … 中継画面（キーなし。公開情報だけ）
import type { Command } from "./commands";
import type { View } from "./views";

/** クライアント → サーバー */
export type ClientMessage =
  | { type: "command"; command: Command; requestId?: string }
  | { type: "ping" };

/** サーバー → クライアント */
export type ServerMessage =
  /**
   * 状態が変わるたびに、その接続の役割に合わせたデータを丸ごと送る
   * at は送ったときのサーバーの時刻（タイマーの残り時間を、端末の時計のずれに左右されずに計算するため）
   */
  | { type: "view"; view: View; at?: number }
  /** コマンドが失敗したとき */
  | { type: "error"; message: string; requestId?: string }
  /** コマンドを受け付け、保存が終わったとき（requestId を付けて送ったコマンドだけ） */
  | { type: "ack"; requestId: string }
  /** 接続を受け付けられないとき（不明なIDなど）。この後切断される */
  | { type: "rejected"; reason: "unknown_user" | "bad_key" | "bad_role" | "deleted" | "bad_session" }
  | { type: "pong" };

/** ログイン（POST /api/login）の結果 */
export type LoginResponse = { ok: true; token: string } | { ok: false; error: string };
