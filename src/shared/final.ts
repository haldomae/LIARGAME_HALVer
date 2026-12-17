// 最終結果（総合ランキング）の共有型（コマンドと画面データ）
// 2026-12-17 確定：最終勝者名義の有効メダルを1枚でも持っている人全員（敗退者も含む）を、ポイント（有効メダル1枚＝100ポイント）の
// 多い順に並べる。同点は同順位で、抽選はしない。有効メダル0枚の人は載せない。表彰は総合1位のみ（同点なら同率1位）。
// 少数決の最終勝者（勝ち残り）と、メダルのポイントによる総合優勝者は別のもの。
// 進行：少数決の終了 → 約束済みの取引を運営が履行 → メダル取引の締切 → 最終集計（順位を固定）→ 結果公開。
// 公開前の順位は参加者・中継画面に送らない
import type { UserId } from "./types";

export type FinalCommand =
  /** 最終集計：今のメダルで順位を固定する（メダル取引を締め切った後だけ） */
  | { type: "final/freeze" }
  /** 最終集計を取り消す（公開も取り消す。例外的な修正・再集計のとき） */
  | { type: "final/unfreeze" }
  /** 固定した総合ランキングを公開する（全員の画面に一斉に出る） */
  | { type: "final/publish" }
  /** 公開を取り消す（順位の固定はそのまま） */
  | { type: "final/unpublish" };

/** 順位表の1行 */
export interface FinalStanding {
  id: UserId;
  name: string;
  /** 順位（同点は同順位） */
  rank: number;
  /** ポイント（有効メダル枚数制では 有効なメダルの枚数 × 1枚のポイント） */
  score: number;
  /** 持っている有効なメダルの枚数 */
  validCount: number;
  /** 最終集計の時点で勝ち残っていたか（少数決の最終勝者か） */
  active: boolean;
}

/** 発表の状態（参加者・中継画面に送ってよい情報だけ） */
export interface FinalRevealView {
  /** 最終集計で順位を固定したか */
  frozen: boolean;
  /** 公開したか */
  published: boolean;
  /** 総合ランキング（公開した後だけ。それまでは空） */
  standings: FinalStanding[];
  /** 総合1位（CHAMPION。同率1位は全員。公開した後だけ） */
  champions: FinalStanding[];
  /** 少数決の最終勝者の名前（確定していれば。総合優勝とは別） */
  lastSurvivors: string[];
  /** 集計方式（表示の単位を変えるため） */
  scoring: "count" | "points";
}

export interface FinalPlayerView extends FinalRevealView {
  screen: "final";
  /** 自分の順位（公開後、ランキングに載っているときだけ） */
  myStanding: FinalStanding | null;
}

export interface FinalScreenView extends FinalRevealView {
  screen: "final";
}

export interface FinalAdminView {
  scoring: "count" | "points";
  /** 今のメダルでの順位（有効メダル0枚の人は除く。集計前の確認用） */
  preview: FinalStanding[];
  /** 固定した順位表（未集計なら null） */
  frozen: FinalStanding[] | null;
  frozenAt: number | null;
  published: boolean;
  /** 固定した順位表の総合1位（同率1位は全員） */
  champions: FinalStanding[];
  /** 最終集計できない理由（できるなら null） */
  freezeBlockedReason: string | null;
}
