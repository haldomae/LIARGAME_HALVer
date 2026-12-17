// 役割ごとの画面データを作る。ここで「その人に見せてよい情報」だけを選ぶ
import { DEFAULT_RULES } from "../../shared/rules";
import type { ScreenId, UserId } from "../../shared/types";
import type { AdminView, MedalEntry, PlayerView, PlayerGameView, ScreenGameView, ScreenView, WaitingRecap } from "../../shared/views";
import { finalAdminView, finalPlayerView, finalScreenView } from "./core/final";
import { medalEntries, validMedalCount } from "./core/medals";
import { gradeOf, gradeValue, scoreBreakdown, scoreOf } from "./core/scoring";
import { game1 } from "./games/game1";
import { game2 } from "./games/game2";
import { game3 } from "./games/game3";
import type { Session } from "./session";
import type { RootState } from "./state";

function playerGameView(state: RootState, userId: UserId): PlayerGameView {
  switch (state.screen) {
    case "waiting":
      return { screen: "waiting" };
    case "game1":
      return game1.playerView(state, userId);
    case "game2":
      return game2.playerView(state, userId);
    case "game3":
      return game3.playerView(state, userId);
    case "final":
      return finalPlayerView(state, userId);
  }
}

/** 待機画面に出す、発表済みのゲーム結果（未発表の勝者は入れない） */
function waitingRecap(state: RootState): WaitingRecap {
  const g1 = state.game1;
  const g1Screen = game1.screenView(state);
  const game1Recap =
    g1.phase === "finished" && g1.announced
      ? {
          rooms: g1Screen.rooms.filter((r) => r.ranking.length > 0).map((r) => ({ name: r.name, winners: r.ranking.filter((x) => x.winner).length })),
          total: g1.winners.length,
        }
      : null;
  const g2 = game2.screenView(state);
  const game2Recap =
    g2.winner !== null
      ? { winnerName: g2.groups[g2.winner]!.name, groups: g2.groups.map((g) => ({ name: g.name, total: g.cash + g.smuggled, members: g.members.length })) }
      : null;
  const g3 = game3.screenView(state);
  return { game1: game1Recap, game2: game2Recap, game3: g3.survivorNames ? { survivors: g3.survivorNames } : null };
}

function screenGameView(state: RootState): ScreenGameView {
  switch (state.screen) {
    case "waiting":
      return { screen: "waiting", recap: waitingRecap(state) };
    case "game1":
      return game1.screenView(state);
    case "game2":
      return game2.screenView(state);
    case "game3":
      return game3.screenView(state);
    case "final":
      return finalScreenView(state);
  }
}

/** 自分の保有メダル。ポイント制のときはグレードと価値も付ける（どちらも発表済みの結果から決まる） */
function playerMedals(state: RootState, userId: UserId): MedalEntry[] {
  const entries = medalEntries(state, userId);
  if (state.scoring.mode !== "points") return entries;
  return entries.map((m) => {
    const grade = gradeOf(state, m.ownerId);
    return { ...m, grade, value: gradeValue(state.scoring, grade) };
  });
}

function medalSummary(state: RootState, userId: UserId): PlayerView["medalSummary"] {
  const entries = medalEntries(state, userId);
  const sum = (valid: boolean) => entries.filter((m) => m.valid === valid).reduce((a, m) => a + m.count, 0);
  return {
    validCount: sum(true),
    invalidCount: sum(false),
    score: scoreOf(state, userId),
    pointsPerMedal: state.scoring.mode === "count" ? state.scoring.pointsPerMedal : null,
  };
}

/** ユーザーが存在しなければ null */
export function buildPlayerView(state: RootState, userId: UserId): PlayerView | null {
  const me = state.users[userId];
  if (!me) return null;
  return {
    role: "player",
    me,
    screen: state.screen,
    medals: playerMedals(state, userId),
    score: state.scoring.mode === "points" ? scoreBreakdown(state, userId) : null,
    medalSummary: medalSummary(state, userId),
    money: state.display.money,
    rule: state.rules[state.screen],
    game: playerGameView(state, userId),
    timer: state.timer,
    notice: state.notice,
  };
}

export function buildScreenView(state: RootState): ScreenView {
  return { role: "screen", screen: state.screen, game: screenGameView(state), rule: state.rules[state.screen], medalRanking: state.screen === "waiting" ? state.medals.published : null, money: state.display.money, timer: state.timer, notice: state.notice };
}

export function buildAdminView(session: Session, online: ReadonlySet<UserId>, operators: readonly string[] = []): AdminView {
  const state = session.state;
  return {
    role: "admin",
    screen: state.screen,
    users: state.userOrder.map((id) => ({
      ...state.users[id]!,
      online: online.has(id),
      validMedalCount: validMedalCount(state, id),
      invalidMedalCount: medalEntries(state, id).filter((m) => !m.valid).reduce((a, m) => a + m.count, 0),
      password: state.auth.credentials[id]?.password ?? null,
    })),
    medals: state.medals,
    game1: game1.adminView(state),
    game2: game2.adminView(state),
    game3: game3.adminView(state),
    final: finalAdminView(state),
    rules: Object.fromEntries(
      (Object.keys(state.rules) as ScreenId[]).map((id) => {
        const r = state.rules[id];
        const d = DEFAULT_RULES[id];
        return [id, { ...r, edited: r.title !== d.title || r.body !== d.body }];
      }),
    ) as AdminView["rules"],
    logs: session.data.logs.slice(-50).reverse(),
    canUndo: session.canUndo,
    undoTarget: session.undoTarget,
    scoring: state.scoring,
    display: state.display,
    timer: state.timer,
    notice: state.notice,
    operators: [...operators],
  };
}
