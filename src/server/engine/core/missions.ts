// シークレットミッション（任意機能。初期値は OFF。OFF のときは既存のゲームに一切影響しない）
// 達成は運営が手動で確認する（自動判定はしない）。報酬は称号のみ、またはポイント制のときだけ少しのポイント（scoring.ts）
import type { MissionAdminView, MissionCommand, MyMissionView, PublishedMission } from "../../../shared/missions";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";

export interface MissionDef {
  id: string;
  title: string;
  detail: string;
}

export interface MissionAchievement {
  at: number;
  /** 中継画面・全員に公開したか（公開するまで、本人と管理者以外には送らない） */
  published: boolean;
  /** 公開したときの画面とターン（その結果と一緒に中継画面に出す） */
  game: PublishedMission["game"] | null;
  turn: number;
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

const MAX_TITLE = 20;
const MAX_DETAIL = 60;

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** 今の画面のターン（公開した達成に付ける） */
function currentTurn(state: RootState): number {
  switch (state.screen) {
    case "game1":
      return state.game1.turn;
    case "game3":
      return state.game3.turn;
    case "game2":
      return state.game2.battles.length;
    default:
      return 0;
  }
}

export function handleMissionCommand(draft: RootState, actor: Actor, cmd: MissionCommand, now = Date.now()): string {
  requireAdmin(actor);
  const m = draft.missions;
  const missionTitle = (id: string | undefined) => m.catalog.find((c) => c.id === id)?.title ?? "（削除されたお題）";
  switch (cmd.type) {
    case "missions/setEnabled":
      if (typeof cmd.enabled !== "boolean") throw new GameError("設定の内容を読み取れませんでした");
      m.enabled = cmd.enabled;
      return `シークレットミッションを${cmd.enabled ? "ON" : "OFF"}にした`;
    case "missions/upsert": {
      const title = typeof cmd.title === "string" ? cmd.title.trim() : "";
      const detail = typeof cmd.detail === "string" ? cmd.detail.trim() : "";
      if (!title || !detail) throw new GameError("お題の名前と内容を入力してください");
      if (title.length > MAX_TITLE || detail.length > MAX_DETAIL) throw new GameError(`名前は${MAX_TITLE}文字、内容は${MAX_DETAIL}文字以内にしてください`);
      if (cmd.id) {
        const def = m.catalog.find((c) => c.id === cmd.id);
        if (!def) throw new GameError("お題が見つかりません");
        def.title = title;
        def.detail = detail;
        return `ミッション「${title}」を編集`;
      }
      m.catalog.push({ id: `m${m.nextId++}`, title, detail });
      return `ミッション「${title}」を追加`;
    }
    case "missions/remove": {
      const def = m.catalog.find((c) => c.id === cmd.id);
      if (!def) throw new GameError("お題が見つかりません");
      if (Object.entries(m.assignments).some(([uid, mid]) => mid === cmd.id && m.achievements[uid])) {
        throw new GameError("このお題を達成した人がいるため削除できません");
      }
      m.catalog = m.catalog.filter((c) => c.id !== cmd.id);
      for (const [uid, mid] of Object.entries(m.assignments)) if (mid === cmd.id) delete m.assignments[uid];
      return `ミッション「${def.title}」を削除（割り当ても解除）`;
    }
    case "missions/assignRandom": {
      if (m.catalog.length === 0) throw new GameError("先にお題を用意してください");
      const targets = draft.userOrder.filter((id) => !m.achievements[id] && (cmd.overwrite || !m.assignments[id]));
      // お題がなるべく均等になるよう、シャッフルしたお題を順番に配る
      let deck: MissionDef[] = [];
      for (const id of shuffle(targets)) {
        if (deck.length === 0) deck = shuffle(m.catalog);
        m.assignments[id] = deck.pop()!.id;
      }
      return `ミッションを ${targets.length} 人にランダムに割り当て`;
    }
    case "missions/assign": {
      if (!draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      if (m.achievements[cmd.userId]) throw new GameError("達成済みの人のミッションは変更できません。先に達成を取り消してください");
      if (cmd.missionId === null) {
        delete m.assignments[cmd.userId];
        return `${userName(draft, cmd.userId)} のミッションを解除`;
      }
      if (!m.catalog.some((c) => c.id === cmd.missionId)) throw new GameError("お題が見つかりません");
      m.assignments[cmd.userId] = cmd.missionId;
      return `${userName(draft, cmd.userId)} にミッション「${missionTitle(cmd.missionId)}」を割り当て`;
    }
    case "missions/achieve": {
      if (!draft.users[cmd.userId]) throw new GameError(`ユーザー「${cmd.userId}」は存在しません`);
      if (cmd.achieved) {
        if (!m.assignments[cmd.userId]) throw new GameError("ミッションが割り当てられていません");
        // 1人1回。二重に付与しない
        if (m.achievements[cmd.userId]) throw new GameError("すでに達成を記録しています");
        m.achievements[cmd.userId] = { at: now, published: false, game: null, turn: 0, publishedAt: null };
        return `${userName(draft, cmd.userId)} のミッション「${missionTitle(m.assignments[cmd.userId])}」の達成を記録（未公開）`;
      }
      if (!m.achievements[cmd.userId]) throw new GameError("達成は記録されていません");
      delete m.achievements[cmd.userId];
      return `${userName(draft, cmd.userId)} のミッションの達成を取り消し`;
    }
    case "missions/publish": {
      const ids = Object.entries(m.achievements)
        .filter(([, a]) => !a.published)
        .map(([id]) => id);
      if (ids.length === 0) throw new GameError("未公開の達成はありません");
      const turn = currentTurn(draft);
      for (const id of ids) m.achievements[id] = { ...m.achievements[id]!, published: true, game: draft.screen, turn, publishedAt: now };
      return `ミッションの達成 ${ids.length} 人を公開`;
    }
    case "missions/unpublish": {
      const a = m.achievements[cmd.userId];
      if (!a?.published) throw new GameError("公開していません");
      m.achievements[cmd.userId] = { ...a, published: false, game: null, turn: 0, publishedAt: null };
      return `${userName(draft, cmd.userId)} のミッションの公開を取り消し`;
    }
  }
}

/** 本人のミッション（OFF・未割り当てなら null） */
export function myMission(state: RootState, userId: UserId): MyMissionView | null {
  const m = state.missions;
  if (!m.enabled) return null;
  const def = m.catalog.find((c) => c.id === m.assignments[userId]);
  if (!def) return null;
  const a = m.achievements[userId];
  return { title: def.title, detail: def.detail, achieved: !!a, published: !!a?.published };
}

/** 公開した達成（OFF なら空）。新しい順 */
export function publishedMissions(state: RootState): PublishedMission[] {
  const m = state.missions;
  if (!m.enabled) return [];
  return Object.entries(m.achievements)
    .filter(([id, a]) => a.published && state.users[id])
    .map(([id, a]) => ({
      name: userName(state, id),
      title: m.catalog.find((c) => c.id === m.assignments[id])?.title ?? "ミッション",
      game: a.game ?? "waiting",
      turn: a.turn,
      room: state.game1.rooms[id] ?? null,
      group: state.game2.groups[id] ?? null,
      at: a.publishedAt ?? a.at,
    }))
    .sort((x, y) => y.at - x.at);
}

export function missionAdminView(state: RootState): MissionAdminView {
  const m = state.missions;
  return {
    enabled: m.enabled,
    catalog: m.catalog,
    rows: state.userOrder.map((id) => ({
      userId: id,
      name: userName(state, id),
      active: state.users[id]?.status === "active",
      missionId: m.assignments[id] ?? null,
      achieved: !!m.achievements[id],
      published: !!m.achievements[id]?.published,
    })),
    unpublished: Object.values(m.achievements).filter((a) => !a.published).length,
  };
}
