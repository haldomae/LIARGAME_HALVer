// シークレットミッション（任意機能。初期値は OFF）の共有型
// 割り当て・未公開の達成は、本人と管理者にだけ送る。中継画面・全員には「公開した達成」だけを送る
import type { UserId } from "./types";

export type MissionCommand =
  /** 機能の ON / OFF（OFF にすると、画面データにミッションの情報を一切入れない） */
  | { type: "missions/setEnabled"; enabled: boolean }
  /** お題を追加・編集する（id がなければ追加） */
  | { type: "missions/upsert"; id?: string; title: string; detail: string }
  /** お題を削除する（達成済みの人がいるお題は削除できない） */
  | { type: "missions/remove"; id: string }
  /** 全員にランダムに割り当てる（お題がなるべく均等になるように）。overwrite が false なら、未割り当ての人だけ */
  | { type: "missions/assignRandom"; overwrite: boolean }
  /** 1人に割り当てる（null で外す。達成済みの人は変更できない） */
  | { type: "missions/assign"; userId: UserId; missionId: string | null }
  /** 達成を記録する／取り消す（運営が手動で確認する。1人1回） */
  | { type: "missions/achieve"; userId: UserId; achieved: boolean }
  /** 未公開の達成をまとめて公開する（今のゲーム・ターンの結果と一緒に中継画面に出す） */
  | { type: "missions/publish" }
  /** 1人の達成の公開を取り消す */
  | { type: "missions/unpublish"; userId: UserId };

export interface MissionDefView {
  id: string;
  title: string;
  detail: string;
}

/** 本人に送る自分のミッション */
export interface MyMissionView {
  title: string;
  detail: string;
  achieved: boolean;
  published: boolean;
}

/** 公開した達成（全員に見せてよい） */
export interface PublishedMission {
  name: string;
  title: string;
  /** 公開したときのゲーム（"game1" など）とターン */
  game: "waiting" | "game1" | "game2" | "game3" | "final";
  turn: number;
  /** 英雄ゲームの部屋（0〜2）・密輸ゲームのグループ（0・1）。分からなければ null */
  room: number | null;
  group: number | null;
  at: number;
}

export interface MissionAdminRow {
  userId: UserId;
  name: string;
  active: boolean;
  missionId: string | null;
  achieved: boolean;
  published: boolean;
}

export interface MissionAdminView {
  enabled: boolean;
  catalog: MissionDefView[];
  rows: MissionAdminRow[];
  /** 未公開の達成の数 */
  unpublished: number;
}
