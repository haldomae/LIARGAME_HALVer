import { describe, expect, it } from "vitest";
import { PHOTO_MAX_BYTES, readAtMost, sniffImageType, unusedPhotoIds } from "../../photo";
import type { Session } from "../session";
import { normalizeState } from "../state";
import { ADMIN, player, run, sessionWithUsers } from "../testing";
import { buildAdminView, buildPlayerView, buildScreenView } from "../views";

const PHOTO = "0123456789abcdef0123456789abcdef";

describe("プロフィール画像", () => {
  it("作成したユーザーには、重複しない自動生成アバターの番号が付く（削除しても使い回さない）", () => {
    const s = sessionWithUsers(Array.from({ length: 120 }, (_, i) => `u${i}`));
    const seeds = s.state.userOrder.map((id) => s.state.users[id]!.avatar.seed);
    expect(new Set(seeds).size).toBe(120);
    expect(s.state.users.u0!.avatar).toEqual({ seed: 0, photo: null });
    run(s, { type: "user/delete", userId: "u119" }, { type: "user/create", users: [{ id: "new", name: "新" }] });
    expect(s.state.users.new!.avatar.seed).toBe(120);
  });

  it("この機能より前に作成したユーザーにも、読み込み時に重複しない番号を付ける（付いている番号は変えない）", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    const saved = structuredClone(s.state) as unknown as { users: Record<string, Record<string, unknown>>; nextAvatarSeed?: number };
    delete saved.users.a!.avatar;
    delete saved.users.c!.avatar;
    delete saved.nextAvatarSeed;
    const state = normalizeState(saved);
    expect(state.users.b!.avatar.seed).toBe(1);
    const seeds = ["a", "b", "c"].map((id) => state.users[id]!.avatar.seed);
    expect(new Set(seeds).size).toBe(3);
    expect(state.nextAvatarSeed).toBeGreaterThan(Math.max(...seeds));
    // 読み込み直しても番号は変わらない
    expect(normalizeState(structuredClone(state))).toEqual(state);
  });

  it("画像の設定・削除は管理者だけ。番号の形式も確認する", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "user/setPhoto", userId: "a", photo: PHOTO });
    expect(s.state.users.a!.avatar).toEqual({ seed: 0, photo: PHOTO });
    run(s, { type: "user/setPhoto", userId: "a", photo: null });
    expect(s.state.users.a!.avatar.photo).toBeNull();
    expect(() => run(s, { type: "user/setPhoto", userId: "a", photo: "../../etc" })).toThrow("正しくありません");
    expect(() => run(s, { type: "user/setPhoto", userId: "zz", photo: PHOTO })).toThrow("存在しません");
    expect(() => s.dispatch(player("a"), { type: "user/setPhoto", userId: "a", photo: PHOTO })).toThrow("管理者のみ");
  });

  it("アバターは英雄ゲームの投票先・ランキング、メダルランキング、最終結果、管理画面のデータに入る", () => {
    const s = sessionWithUsers(["a", "b", "c"]);
    s.dispatch(ADMIN, { type: "user/setPhoto", userId: "b", photo: PHOTO });
    run(s, { type: "flow/setScreen", screen: "game1" }, ...["a", "b", "c"].map((id) => ({ type: "game1/assign" as const, userId: id, room: 0 as const })), { type: "game1/startTurn" });
    const g = buildPlayerView(s.state, "a")!.game;
    if (g.screen !== "game1") throw new Error();
    expect(g.candidates.find((c) => c.id === "b")?.avatar).toEqual({ seed: 1, photo: PHOTO });
    expect(g.ranking.find((r) => r.id === "c")?.avatar).toEqual({ seed: 2, photo: null });
    expect(buildScreenView(s.state).medalRanking.find((r) => r.userId === "b")?.avatar.photo).toBe(PHOTO);
    expect(buildAdminView(s, new Set()).users.find((u) => u.id === "b")?.avatar.photo).toBe(PHOTO);
    expect(buildPlayerView(s.state, "b")!.me.avatar.photo).toBe(PHOTO);
  });
});

describe("使われなくなった画像の判定", () => {
  const A = "a".repeat(32);
  const B = "b".repeat(32);
  const unused = (s: Session, stored: string[]) => unusedPhotoIds(stored, [s.state, ...s.data.history.map((h) => h.state)]);

  it("置き換え・削除した画像は、取り消しで戻せる間は残し、戻せなくなったら削除の対象にする", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "user/setPhoto", userId: "a", photo: A }, { type: "user/setPhoto", userId: "a", photo: B });
    // A は取り消せば戻るので残す
    expect(unused(s, [A, B])).toEqual([]);
    run(s, { type: "admin/undo" });
    expect(s.state.users.a!.avatar.photo).toBe(A);
    run(s, { type: "user/setPhoto", userId: "a", photo: B });
    // 取り消しの履歴（30件）から外れると、A は削除の対象になる。使用中の B は対象にならない
    for (let i = 0; i < 31; i++) run(s, { type: "medal/setInitialCount", count: i });
    expect(unused(s, [A, B])).toEqual([A]);
  });

  it("削除したユーザーの画像も、取り消せなくなったら削除の対象にする", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "user/setPhoto", userId: "b", photo: B }, { type: "user/delete", userId: "b" });
    expect(unused(s, [B])).toEqual([]);
    for (let i = 0; i < 31; i++) run(s, { type: "medal/setInitialCount", count: i });
    expect(unused(s, [B])).toEqual([B]);
  });

  it("リセットで履歴が消えると、今の状態で使われていない画像は削除の対象になる", () => {
    const s = sessionWithUsers(["a", "b"]);
    run(s, { type: "user/setPhoto", userId: "a", photo: A }, { type: "user/setPhoto", userId: "b", photo: B }, { type: "user/setPhoto", userId: "a", photo: null });
    run(s, { type: "reset/game", game: "game1" });
    expect(s.data.history).toEqual([]);
    expect(unused(s, [A, B])).toEqual([A]);
    run(s, { type: "reset/users" });
    expect(unused(s, [A, B])).toEqual([A, B]);
  });
});

describe("画像の形式の判定", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  it("PNG・JPEG・WebP だけを受け付ける", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  });
  it("SVG・GIF・HTML・申告だけの形式は受け付けない", () => {
    const text = (t: string) => new TextEncoder().encode(t);
    expect(sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffImageType(text("GIF89a......"))).toBeNull();
    expect(sniffImageType(text("<html><script></script></html>"))).toBeNull();
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("画像の大きさの上限", () => {
  it("上限は 1枚 30KB", () => {
    expect(PHOTO_MAX_BYTES).toBe(30 * 1024);
  });
  // 少しずつ届く本文（Content-Length の申告がない送り方）
  const chunked = (sizes: number[]) => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        const n = sizes[pulled++];
        if (n === undefined) c.close();
        else c.enqueue(new Uint8Array(n).fill(pulled));
      },
    });
    return { request: new Request("http://x/api/avatar", { method: "POST", body, duplex: "half" } as RequestInit), pulled: () => pulled };
  };
  it("上限ちょうどまでは読み込む", async () => {
    const { request } = chunked([10 * 1024, 10 * 1024, 10 * 1024]);
    const data = await readAtMost(request, PHOTO_MAX_BYTES);
    expect(data?.byteLength).toBe(PHOTO_MAX_BYTES);
    expect(new Uint8Array(data!)[10 * 1024]).toBe(2); // 順番どおりにつながっている
  });
  it("上限を超えたら、残りを読まずに null を返す", async () => {
    const { request, pulled } = chunked([20 * 1024, 20 * 1024, 20 * 1024, 20 * 1024]);
    expect(await readAtMost(request, PHOTO_MAX_BYTES)).toBeNull();
    expect(pulled()).toBeLessThan(4);
  });
  it("本文がなければ空", async () => {
    expect((await readAtMost(new Request("http://x/", { method: "POST" }), PHOTO_MAX_BYTES))?.byteLength).toBe(0);
  });
});
