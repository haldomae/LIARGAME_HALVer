// 最終結果（総合ランキング）
// - 最終勝者名義の有効メダルを1枚でも持っている人全員（敗退者も含む）を、ポイントの多い順に並べる（同点は同順位・抽選なし）
// - 管理者が「最終集計」を押した時点の順位を固定する（その後のメダルの移動では変わらない）。メダル取引の締切の後だけ集計できる
// - 「結果公開」で全員に一斉に出す。公開前の順位は参加者・中継画面に送らない
// - 表彰は総合1位のみ（同率1位は全員を1位として出し、表彰の方法は運営が判断する）
import type { FinalAdminView, FinalCommand, FinalPlayerView, FinalRevealView, FinalScreenView, FinalStanding } from "../../../shared/final";
import type { UserId } from "../../../shared/types";
import { requireAdmin, type Actor } from "../actor";
import { GameError } from "../errors";
import { userName, type RootState } from "../state";
import { rankUsers, scoringMode } from "./scoring";

export interface FinalState {
  /** 最終集計で固定した順位表。未集計なら null */
  frozen: FinalStanding[] | null;
  frozenAt: number | null;
  /** 結果を公開したか */
  published: boolean;
}

export function createFinalState(): FinalState {
  return { frozen: null, frozenAt: null, published: false };
}

/** 総合ランキング（有効メダルを1枚以上持っている人全員。敗退者も含む） */
function standings(state: RootState): FinalStanding[] {
  return rankUsers(state, { includeEliminated: true }).filter((r) => r.validCount >= 1);
}

function championsOf(list: FinalStanding[]): FinalStanding[] {
  return list.filter((r) => r.rank === 1);
}

/** 少数決の最終勝者（確定していれば） */
function lastSurvivors(state: RootState): string[] {
  const g = state.game3;
  return g.settled ? g.survivors.map((id) => userName(state, id)) : [];
}

function freezeBlockedReason(state: RootState): string | null {
  if (state.final.frozen) return "すでに最終集計をしています";
  if (!state.medals.tradingClosed) return "先にメダル取引を締め切ってください（約束済みの取引を履行してから締め切ります）";
  return null;
}

function revealView(state: RootState): FinalRevealView {
  const f = state.final;
  const list = f.published && f.frozen ? f.frozen : [];
  return { frozen: f.frozen !== null, published: f.published, standings: list, champions: championsOf(list), lastSurvivors: lastSurvivors(state), scoring: scoringMode(state) };
}

export function handleFinalCommand(draft: RootState, actor: Actor, cmd: FinalCommand): string {
  requireAdmin(actor);
  const f = draft.final;
  switch (cmd.type) {
    case "final/freeze": {
      const blocked = freezeBlockedReason(draft);
      if (blocked) throw new GameError(blocked);
      f.frozen = standings(draft);
      f.frozenAt = Date.now();
      f.published = false;
      const champ = championsOf(f.frozen);
      return `最終集計：${f.frozen.length} 人の順位を固定（1位：${champ.map((r) => r.name).join("、") || "なし"}${champ.length > 1 ? "・同率" : ""}）`;
    }
    case "final/unfreeze":
      if (!f.frozen) throw new GameError("まだ最終集計をしていません");
      f.frozen = null;
      f.frozenAt = null;
      f.published = false;
      return "最終集計を取り消し（公開も取り消し。修正の後に集計し直す）";
    case "final/publish":
      if (!f.frozen) throw new GameError("先に最終集計をしてください");
      if (f.published) throw new GameError("すでに公開しています");
      if (f.frozen.length === 0) throw new GameError("ランキングに載る人がいません（有効メダルを持っている人がいません）");
      f.published = true;
      return `総合ランキングを公開（${f.frozen.length} 人・1位：${championsOf(f.frozen).map((r) => r.name).join("、")}）`;
    case "final/unpublish":
      if (!f.published) throw new GameError("まだ公開していません");
      f.published = false;
      return "総合ランキングの公開を取り消し（順位の固定はそのまま）";
  }
}

export function finalPlayerView(state: RootState, userId: UserId): FinalPlayerView {
  const v = revealView(state);
  return { screen: "final", ...v, myStanding: v.standings.find((r) => r.id === userId) ?? null };
}

export function finalScreenView(state: RootState): FinalScreenView {
  return { screen: "final", ...revealView(state) };
}

export function finalAdminView(state: RootState): FinalAdminView {
  const f = state.final;
  return {
    scoring: scoringMode(state),
    preview: standings(state),
    frozen: f.frozen,
    frozenAt: f.frozenAt,
    published: f.published,
    champions: championsOf(f.frozen ?? []),
    freezeBlockedReason: freezeBlockedReason(state),
  };
}
