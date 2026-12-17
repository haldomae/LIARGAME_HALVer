import { describe, expect, it } from "vitest";
import type { Game3Answer, Game3PlayerView, Game3ScreenView } from "../../../shared/games/game3";
import type { Session } from "../session";
import { player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

/** o をオーナーにして、ターン1の質問を入れて投票中にする */
function votingSession(ids = ["o", "a", "b", "c", "d"]): Session {
  const s = sessionWithUsers(ids);
  run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
  s.dispatch(player("o"), { type: "game3/setQuestion", text: "朝はパン派？" });
  run(s, { type: "game3/openVoting" });
  return s;
}

function answer(s: Session, id: string, a: Game3Answer): void {
  s.dispatch(player(id), { type: "game3/answer", answer: a });
}

function playerGame(s: Session, id: string): Game3PlayerView {
  const game = buildPlayerView(s.state, id)!.game;
  if (game.screen !== "game3") throw new Error("game3 のはず");
  return game;
}

function screenGame(s: Session): Game3ScreenView {
  const game = buildScreenView(s.state).game;
  if (game.screen !== "game3") throw new Error("game3 のはず");
  return game;
}

describe("ゲーム3：少数決", () => {
  it("質問は投票が始まるまでオーナーにだけ見える", () => {
    const s = sessionWithUsers(["o", "a"]);
    run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    s.dispatch(player("o"), { type: "game3/setQuestion", text: "  犬派？ " });
    expect(playerGame(s, "o").question).toBe("犬派？");
    expect(playerGame(s, "a").question).toBeNull();
    expect(screenGame(s).question).toBeNull();
    run(s, { type: "game3/openVoting" });
    expect(playerGame(s, "a").question).toBe("犬派？");
    expect(screenGame(s).question).toBe("犬派？");
  });

  it("質問を入力できるのはオーナー（入力中のみ）と管理者だけ", () => {
    const s = sessionWithUsers(["o", "a"]);
    run(s, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    expect(() => s.dispatch(player("a"), { type: "game3/setQuestion", text: "x" })).toThrow("オーナーだけ");
    expect(() => s.dispatch(player("o"), { type: "game3/setQuestion", text: "   " })).toThrow("質問を入力してください");
    run(s, { type: "game3/setQuestion", text: "管理者が直した質問" }, { type: "game3/openVoting" });
    expect(() => s.dispatch(player("o"), { type: "game3/setQuestion", text: "y" })).toThrow("今は質問を入力できません");
    run(s, { type: "game3/setQuestion", text: "投票中に管理者が修正" });
    expect(s.state.game3.question).toBe("投票中に管理者が修正");
  });

  it("オーナーも投票できる。締切まで変更でき、他人の投票は見えない", () => {
    const s = votingSession();
    answer(s, "o", "yes");
    expect(playerGame(s, "o")).toMatchObject({ myAnswer: "yes", canAnswer: true });
    answer(s, "a", "yes");
    answer(s, "a", "no");
    answer(s, "b", "yes");
    expect(playerGame(s, "a").myAnswer).toBe("no");
    const viewB = playerGame(s, "b");
    expect(viewB.progress).toEqual({ answered: 3, total: 5, optional: 0 });
    expect(viewB.result).toBeNull();
    expect(JSON.stringify(viewB)).not.toContain('"no"');
    expect(screenGame(s).result).toBeNull();
  });

  it("締め切ると投票できず、自分が入れた答えだけが見える。結果は発表まで出ない", () => {
    const s = votingSession();
    answer(s, "a", "yes");
    run(s, { type: "game3/close" });
    expect(() => answer(s, "b", "no")).toThrow("今は投票できません");
    expect(playerGame(s, "a").myAnswer).toBe("yes");
    expect(playerGame(s, "a").result).toBeNull();
  });

  it("有効なユーザーが多数派になると敗退する。敗退者の票も判定に数え、敗退者は復活しない", () => {
    const s = votingSession();
    run(s, { type: "user/setStatus", userId: "d", status: "eliminated" });
    answer(s, "a", "yes");
    answer(s, "b", "no");
    answer(s, "c", "yes");
    answer(s, "d", "yes"); // 敗退者の票で yes が多数派になる
    run(s, { type: "game3/close" }, { type: "game3/reveal" });

    expect(s.state.users.a).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
    expect(s.state.users.c).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
    expect(s.state.users.b?.status).toBe("active");
    expect(s.state.users.d).toMatchObject({ status: "eliminated", eliminatedIn: "manual" });
    // 勝ち残りのオーナー（o）は投票しなかったので敗退
    expect(s.state.users.o).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });

    expect(screenGame(s).result).toMatchObject({ yes: 3, no: 1, majority: "yes", eliminatedNames: ["名前o", "名前a", "名前c"], noAnswerNames: ["名前o"] });
    expect(playerGame(s, "a").myOutcome).toBe("majority");
    expect(playerGame(s, "b").myOutcome).toBe("minority");
    expect(playerGame(s, "o").myOutcome).toBe("no_answer");
  });

  it("勝ち残りの投票は必須（投票しなければ敗退）。敗退者の投票は任意で、投票しなくても変わらない", () => {
    const s = votingSession();
    run(s, { type: "user/setStatus", userId: "d", status: "eliminated" });
    expect(playerGame(s, "a").mustAnswer).toBe(true);
    expect(playerGame(s, "d").mustAnswer).toBe(false);
    answer(s, "o", "no");
    answer(s, "a", "yes");
    answer(s, "b", "no");
    // c（勝ち残り）は投票しない。d（敗退）も投票しない
    expect(playerGame(s, "a").progress).toEqual({ answered: 3, total: 4, optional: 0 });
    answer(s, "d", "no");
    expect(playerGame(s, "a").progress).toEqual({ answered: 3, total: 4, optional: 1 });
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    // yes 1 / no 3 → 少数派は yes（a）。多数派の o・b と、投票しなかった c が敗退
    expect(s.state.users.a?.status).toBe("active");
    expect(["o", "b", "c"].map((id) => s.state.users[id]?.status)).toEqual(["eliminated", "eliminated", "eliminated"]);
    // 敗退者 d は少数派でも多数派でも復活しない
    expect(s.state.users.d).toMatchObject({ status: "eliminated", eliminatedIn: "manual" });
    expect(screenGame(s).result?.noAnswerNames).toEqual(["名前c"]);
    expect(s.data.logs.at(-1)?.summary).toContain("うち投票しなかった 1 人");
  });

  it("無効なターン（同数・片方が0票）では、投票しなかった勝ち残りも敗退しない", () => {
    const s = votingSession();
    answer(s, "a", "yes");
    answer(s, "b", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(screenGame(s).result).toMatchObject({ majority: null, eliminatedNames: [], noAnswerNames: [] });
    expect(["o", "a", "b", "c", "d"].every((id) => s.state.users[id]?.status === "active")).toBe(true);
  });

  it("オーナーは管理画面で選ぶほか、勝ち残りの人からランダムにも選べる", () => {
    const s = sessionWithUsers(["o", "a", "b"]);
    run(s, { type: "user/setStatus", userId: "b", status: "eliminated" }, { type: "game3/setOwner", userId: "o" });
    for (let i = 0; i < 10; i++) {
      run(s, { type: "game3/setOwner", userId: "o" }, { type: "game3/randomOwner" });
      // 敗退者（b）と今のオーナー（o）は選ばない
      expect(s.state.game3.ownerId).toBe("a");
    }
    expect(() => s.dispatch(player("a"), { type: "game3/randomOwner" })).toThrow("管理者のみ");
  });

  it("オーナーの票も多数派・少数派の判定に数え、多数派ならオーナーも敗退する", () => {
    const s = votingSession();
    answer(s, "o", "yes");
    answer(s, "a", "yes");
    answer(s, "b", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(screenGame(s).result).toMatchObject({ yes: 2, no: 1, majority: "yes" });
    expect(s.state.users.o).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
    expect(playerGame(s, "o").myOutcome).toBe("majority");
  });

  it("勝ち残った人を確定すると、選んだ人は有効（敗退者は復活）、それ以外の有効な人は敗退になる", () => {
    const s = votingSession();
    run(s, { type: "user/setStatus", userId: "d", status: "eliminated" });
    run(s, { type: "game3/close" }, { type: "game3/reveal" }, { type: "game3/settle", survivors: ["a", "d"] });
    expect(s.state.game3).toMatchObject({ phase: "finished", survivors: ["a", "d"] });
    expect(s.state.users.a?.status).toBe("active");
    expect(s.state.users.d).toMatchObject({ status: "active", eliminatedIn: null });
    for (const id of ["o", "b", "c"]) expect(s.state.users[id]).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
    expect(screenGame(s).survivorNames).toEqual(["名前a", "名前d"]);
    expect(playerGame(s, "a").mySurvival).toBe("survivor");
    expect(playerGame(s, "b").mySurvival).toBe("eliminated");

    // 選び直すと、外した人は敗退、加えた人は復活する
    run(s, { type: "game3/settle", survivors: ["b"] });
    expect(s.state.users.b?.status).toBe("active");
    expect(s.state.users.a).toMatchObject({ status: "eliminated", eliminatedIn: "game3" });
  });

  it("勝ち残りは、確定するまで見せない。投票中は確定できず、1人以上選ぶ必要がある", () => {
    const s = votingSession();
    expect(playerGame(s, "a").survivorNames).toBeNull();
    expect(() => run(s, { type: "game3/settle", survivors: ["a"] })).toThrow("投票中のターンがあります");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(() => run(s, { type: "game3/settle", survivors: ["zzz"] })).toThrow("存在しません");
    expect(() => s.dispatch(player("a"), { type: "game3/settle", survivors: ["a"] })).toThrow("管理者のみ");
  });

  it("同数のときはそのターンは無効で、誰も敗退しない", () => {
    const s = votingSession();
    answer(s, "a", "yes");
    answer(s, "b", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(s.state.users.a?.status).toBe("active");
    expect(s.state.users.b?.status).toBe("active");
    expect(playerGame(s, "a").myOutcome).toBe("void");
    expect(playerGame(s, "c").myOutcome).toBe("no_answer");
    expect(screenGame(s).result?.majority).toBeNull();
  });

  it("片方が0票（全員が同じ答え）のときもそのターンは無効で、多数派の勝ち残りも敗退しない", () => {
    const s = votingSession();
    answer(s, "a", "yes");
    answer(s, "b", "yes");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(s.state.users.a?.status).toBe("active");
    expect(s.state.users.b?.status).toBe("active");
    expect(playerGame(s, "a").myOutcome).toBe("void");
    expect(screenGame(s).result).toMatchObject({ yes: 2, no: 0, majority: null, eliminatedNames: [] });
    expect(s.data.logs.at(-1)?.summary).toContain("片方が0票のため無効");
  });

  it("誰も投票しなかったターンも無効", () => {
    const s = votingSession();
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(screenGame(s).result).toMatchObject({ yes: 0, no: 0, majority: null });
  });

  it("ターン数の制限はない。次のターンは質問と投票がリセットされる", () => {
    const s = votingSession();
    answer(s, "a", "yes");
    run(s, { type: "game3/close" }, { type: "game3/reveal" }, { type: "game3/startTurn" });
    expect(s.state.game3).toMatchObject({ turn: 2, question: "", answers: {}, phase: "question" });
    expect(playerGame(s, "a").result).toBeNull();
    for (let i = 0; i < 5; i++) {
      run(s, { type: "game3/setQuestion", text: "q" }, { type: "game3/openVoting" }, { type: "game3/close" }, { type: "game3/reveal" }, { type: "game3/startTurn" });
    }
    expect(s.state.game3.turn).toBe(7);
    expect(JSON.stringify(buildScreenView(s.state).game)).not.toContain("totalTurns");
  });

  it("進行の順番を守らないと操作できない", () => {
    const s = sessionWithUsers(["o", "a"]);
    expect(() => run(s, { type: "game3/startTurn" })).toThrow("オーナーを選んで");
    run(s, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
    expect(() => run(s, { type: "game3/openVoting" })).toThrow("質問がまだ入力されていません");
    expect(() => run(s, { type: "game3/reveal" })).toThrow("先に投票を締め切って");
  });

  it("プレイヤーは管理者の操作をできない", () => {
    const s = votingSession();
    expect(() => s.dispatch(player("a"), { type: "game3/close" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game3/reveal" })).toThrow("管理者のみ");
    expect(() => s.dispatch(player("a"), { type: "game3/setOwner", userId: "a" })).toThrow("管理者のみ");
  });
});

describe("少数決：再投票と終了", () => {
  const voidTurn = () => {
    const s = votingSession();
    answer(s, "a", "yes");
    answer(s, "b", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    return s;
  };
  it("無効のターンは、同じ質問で再投票できる。ターン数には数えない。新しい質問で次のターンにもできる", () => {
    const s = voidTurn();
    run(s, { type: "game3/revote" });
    expect(s.state.game3).toMatchObject({ turn: 1, phase: "voting", revote: true, answers: {}, question: "朝はパン派？" });
    expect(screenGame(s)).toMatchObject({ revote: true, turn: 1 });
    // 再投票も無効なら敗退者なし。続けて再投票するか、新しい質問で次のターンにする
    answer(s, "a", "yes");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(s.state.game3.results.at(-1)).toMatchObject({ turn: 1, revote: true, majority: null, eliminated: [] });
    expect(buildAdminView(s, new Set()).game3.canRevote).toBe(true);
    run(s, { type: "game3/startTurn" });
    expect(s.state.game3).toMatchObject({ turn: 2, revote: false });
  });
  it("有効なターンや、発表前は再投票できない", () => {
    const s = votingSession();
    expect(() => run(s, { type: "game3/revote" })).toThrow("結果の発表後");
    for (const id of ["o", "a", "d"]) answer(s, id, "yes");
    answer(s, "b", "no");
    answer(s, "c", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(() => run(s, { type: "game3/revote" })).toThrow("有効なので");
  });
  it("再投票の結果は前のターンの結果と並べて見られる", () => {
    const s = voidTurn();
    run(s, { type: "game3/revote" });
    answer(s, "a", "yes");
    answer(s, "b", "no");
    answer(s, "c", "no");
    run(s, { type: "game3/close" }, { type: "game3/reveal" });
    expect(screenGame(s).history.map((r) => [r.turn, r.revote])).toEqual([
      [1, false],
      [1, true],
    ]);
  });
  it("勝ち残りの人数を見せる。0人でも確定できる", () => {
    const s = votingSession();
    expect(screenGame(s).activeCount).toBe(5);
    run(s, { type: "game3/close" }, { type: "game3/reveal" }, { type: "game3/settle", survivors: [] });
    expect(screenGame(s).survivorNames).toEqual([]);
    expect(s.state.userOrder.every((id) => s.state.users[id]?.status === "eliminated")).toBe(true);
  });

  describe("2026-12-17 の変更", () => {
    it("オーナーが送った質問は運営の確認待ちになり、承認（投票の開始）まで他の人に送らない", () => {
      const s = sessionWithUsers(["o", "a"]);
      run(s, { type: "flow/setScreen", screen: "game3" }, { type: "game3/setOwner", userId: "o" }, { type: "game3/startTurn" });
      s.dispatch(player("o"), { type: "game3/setQuestion", text: "犬派？" });
      expect(playerGame(s, "o").questionPending).toBe(true);
      expect(buildAdminView(s, new Set()).game3.questionSubmitted).toBe(true);
      expect(JSON.stringify(buildPlayerView(s.state, "a"))).not.toContain("犬派");
      expect(JSON.stringify(buildScreenView(s.state))).not.toContain("犬派");
      run(s, { type: "game3/setQuestion", text: "猫派ですか？" }, { type: "game3/openVoting" });
      expect(screenGame(s).question).toBe("猫派ですか？");
    });

    it("勝ち残りが0人になる結果は無効になり、誰も敗退しない", () => {
      const s = votingSession(["o", "a", "b"]);
      run(s, { type: "user/setStatus", userId: "b", status: "eliminated" });
      // 勝ち残り（o, a）は2人とも多数派、敗退者 b だけが少数派
      answer(s, "o", "yes");
      answer(s, "a", "yes");
      answer(s, "b", "no");
      expect(buildAdminView(s, new Set()).game3.preview).toBeNull();
      run(s, { type: "game3/close" });
      expect(buildAdminView(s, new Set()).game3.preview).toMatchObject({ majority: null, voidReason: "勝ち残りが0人", eliminatedIds: [] });
      run(s, { type: "game3/reveal" });
      expect([s.state.users.o?.status, s.state.users.a?.status]).toEqual(["active", "active"]);
      expect(s.data.logs.at(-1)?.summary).toContain("勝ち残りが0人のため無効");
      expect(buildAdminView(s, new Set()).game3.canRevote).toBe(true);
    });

    it("再投票は初期値では何度でもできる（最後の1人まで続ける）", () => {
      const s = votingSession(["o", "a", "b", "c"]);
      for (let i = 0; i < 4; i++) run(s, { type: "game3/close" }, { type: "game3/reveal" }, { type: "game3/revote" });
      expect(s.state.game3.revotesUsed).toBe(4);
    });

    it("再投票の回数は運営が制限できる", () => {
      const s = votingSession(["o", "a", "b", "c"]);
      run(s, { type: "game3/setMaxRevotes", count: 2 }, { type: "game3/close" }, { type: "game3/reveal" });
      run(s, { type: "game3/revote" }, { type: "game3/close" }, { type: "game3/reveal" });
      run(s, { type: "game3/revote" }, { type: "game3/close" }, { type: "game3/reveal" });
      expect(() => run(s, { type: "game3/revote" })).toThrow("2 回まで");
      expect(() => s.dispatch(player("o"), { type: "game3/setMaxRevotes", count: 5 })).toThrow("管理者のみ");
    });

    it("最後の1人が決まると自動で終了し、新しいターンは始められない", () => {
      const s = votingSession(["o", "a", "b"]);
      answer(s, "o", "yes");
      answer(s, "a", "no");
      answer(s, "b", "no");
      run(s, { type: "game3/close" }, { type: "game3/reveal" });
      expect(s.state.game3).toMatchObject({ phase: "finished", settled: true, survivors: ["o"] });
      expect(playerGame(s, "a").survivorNames).toEqual(["名前o"]);
      expect(() => run(s, { type: "game3/startTurn" })).toThrow("終了しています");
    });

    it("途中退室中の人は投票できず、投票しなくても敗退しない", () => {
      const s = votingSession(["o", "a", "b", "c"]);
      run(s, { type: "user/setLeft", userId: "c", left: true });
      expect(playerGame(s, "c")).toMatchObject({ excluded: true, mustAnswer: false });
      expect(() => answer(s, "c", "yes")).toThrow("途中退室中");
      answer(s, "o", "yes");
      answer(s, "a", "no");
      answer(s, "b", "no");
      expect(playerGame(s, "o").progress).toMatchObject({ answered: 3, total: 3 });
      run(s, { type: "game3/close" }, { type: "game3/reveal" });
      expect(s.state.users.c?.status).toBe("active");
      // 勝ち残りが2人（o と退室中の c）なので、自動では終了しない
      expect(s.state.game3.phase).toBe("result");
    });

    it("ランダムなオーナーは、勝ち残りで在室している人から選ぶ", () => {
      const s = sessionWithUsers(["a", "b", "c"]);
      run(s, { type: "user/setStatus", userId: "a", status: "eliminated" }, { type: "user/setLeft", userId: "b", left: true });
      for (let i = 0; i < 5; i++) {
        run(s, { type: "game3/setOwner", userId: null }, { type: "game3/randomOwner" });
        expect(s.state.game3.ownerId).toBe("c");
      }
    });
  });
});
