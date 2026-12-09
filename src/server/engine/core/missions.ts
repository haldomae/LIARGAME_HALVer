// シークレットミッション（任意機能。初期値は OFF。OFF のときは既存のゲームに一切影響しない）
// 達成は運営が手動で確認する（自動判定はしない）。報酬は称号のみ、またはポイント制のときだけ少しのポイント
import type { UserId } from "../../../shared/types";

export interface MissionDef {
  id: string;
  title: string;
  detail: string;
}

export interface MissionAchievement {
  at: number;
  /** 中継画面・全員に公開したか（公開するまで、本人と管理者以外には送らない） */
  published: boolean;
  /** 公開したときのゲームとターン（例：「英雄ゲーム ターン1」）。中継画面で、その結果と一緒に出す */
  context: string | null;
  publishedAt: number | null;
}

export interface MissionState {
  enabled: boolean;
  catalog: MissionDef[];
  /** ユーザーID → ミッションID（原則1人1件） */
  assignments: Record<UserId, string>;
  /** ユーザーID → 達成（1人1回。二重に付与しない） */
  achievements: Record<UserId, MissionAchievement>;
  nextId: number;
}

/** 初期のお題（ゲームの進行を妨げない、簡単なもの。敗退者でも達成できるものを含む） */
export const DEFAULT_MISSIONS: MissionDef[] = [
  { id: "m1", title: "ネゴシエーター", detail: "3人以上と交渉する" },
  { id: "m2", title: "トレーダー", detail: "他の参加者とメダルを交換する" },
  { id: "m3", title: "パートナー", detail: "誰かにメダルを1枚譲渡する" },
  { id: "m4", title: "エージェント", detail: "密輸ゲームで密輸役か検査役を担当する" },
  { id: "m5", title: "ストラテジスト", detail: "他の参加者と作戦会議をする" },
  { id: "m6", title: "ノーギブアップ", detail: "少数決に参加して投票する" },
  { id: "m7", title: "コレクター", detail: "違う2人が発行したメダルを持つ" },
  { id: "m8", title: "ラストホルダー", detail: "最終集計のときに有効なメダルを1枚以上持っている" },
];

export function createMissionState(): MissionState {
  return { enabled: false, catalog: DEFAULT_MISSIONS.map((m) => ({ ...m })), assignments: {}, achievements: {}, nextId: DEFAULT_MISSIONS.length + 1 };
}
