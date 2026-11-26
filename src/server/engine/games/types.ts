import type { UserId } from "../../../shared/types";
import type { Actor } from "../actor";
import type { RootState } from "../state";

/**
 * 1つのゲームが実装するもの。新しいゲームもこの形に合わせる
 * - handle: コマンドを処理する。draft（コピー済みの状態）を直接書き換えてよい。
 *           ルール違反は GameError を投げる。戻り値は操作ログに残す要約文
 * - *View: 役割ごとに「見せてよい情報だけ」を返す
 */
export interface GameModule<C extends { type: string }, PV, SV, AV> {
  handle(draft: RootState, actor: Actor, command: C): string;
  playerView(state: RootState, userId: UserId): PV;
  screenView(state: RootState): SV;
  adminView(state: RootState): AV;
}
