// Durable Object「GameRoom」：全員が接続する部屋（1つだけ作る）
// - 状態は Session（engine/session.ts）が持ち、ここは通信と保存だけを担当する
// - WebSocket Hibernation API を使う（接続中でも処理がなければ休止でき、無料枠を節約できる）
import { DurableObject } from "cloudflare:workers";
import type { ClientMessage, ServerMessage } from "../shared/protocol";
import type { Role, UserId } from "../shared/types";
import type { View } from "../shared/views";
import type { Actor } from "./engine/actor";
import { GameError } from "./engine/errors";
import { Session, type HistoryEntry, type SessionData } from "./engine/session";
import { normalizeState } from "./engine/state";
import { PHOTO_ID } from "./engine/core/users";
import { PHOTO_MAX_BYTES, photoIdsInUse, readAtMost, sniffImageType, unusedPhotoIds, type PhotoBlob } from "./photo";
import { buildAdminView, buildPlayerView, buildScreenView } from "./engine/views";

/** 各接続に付けておく情報（休止から復帰しても残る） */
interface Attachment {
  role: Role;
  userId?: UserId;
}

interface Meta {
  /** 保存している画像の番号（この項目がない古いデータでは、読み込み時に保存先から数え直す） */
  photoIds?: string[];
  seq: number;
  nextHistoryId: number;
  historyIds: number[];
  playerActedSinceAdmin: boolean;
}

/** 画面への一斉送信をまとめる間隔（ms）。投票が集中しても送信回数を抑える */
const BROADCAST_DELAY = 50;
/** プレイヤー操作の保存をまとめる間隔（ms）。書き込み回数（無料枠）を抑える */
const PLAYER_SAVE_DELAY = 2000;

const histKey = (id: number) => `hist:${id}`;
/** プロフィール画像の本体の保存先（状態とは別に保存する。状態は操作ごとに複製されるため） */
const photoKey = (id: string) => `photo:${id}`;

export class GameRoom extends DurableObject<Env> {
  private session = new Session();
  private storedHistoryIds: number[] = [];
  /** 保存先にある画像の番号 */
  private storedPhotoIds = new Set<string>();
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(() => this.load());
    // 接続維持用の ping には、休止中の Durable Object を起こさずに自動で応答する
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  // ---------- 保存と読み込み ----------

  private async load(): Promise<void> {
    const meta = await this.ctx.storage.get<Meta>("meta");
    if (!meta) return; // 初回起動
    const state = await this.ctx.storage.get<SessionData["state"]>("state");
    const logs = (await this.ctx.storage.get<SessionData["logs"]>("logs")) ?? [];
    const hist = await this.ctx.storage.get<HistoryEntry["state"]>(meta.historyIds.map(histKey));
    if (!state) return;
    // 古いバージョンで保存したデータでも動くように、足りない項目を補う（取り消し用の履歴も同じ）
    const history: HistoryEntry[] = meta.historyIds
      .filter((id) => hist.has(histKey(id)))
      .map((id) => ({ id, state: normalizeState(hist.get(histKey(id))) }));
    this.session = new Session({
      state: normalizeState(state),
      logs,
      history,
      seq: meta.seq,
      nextHistoryId: meta.nextHistoryId,
      playerActedSinceAdmin: meta.playerActedSinceAdmin,
    });
    this.storedHistoryIds = history.map((h) => h.id);
    this.storedPhotoIds = new Set(meta.photoIds ?? [...(await this.ctx.storage.list({ prefix: "photo:" })).keys()].map((k) => k.slice("photo:".length)));
  }

  private async save(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const d = this.session.data;
    const currentIds = d.history.map((h) => h.id);
    const stored = new Set(this.storedHistoryIds);
    const toWrite = d.history.filter((h) => !stored.has(h.id));
    const toDelete = this.storedHistoryIds.filter((id) => !currentIds.includes(id));

    const meta: Meta = {
      seq: d.seq,
      nextHistoryId: d.nextHistoryId,
      historyIds: currentIds,
      playerActedSinceAdmin: d.playerActedSinceAdmin,
      photoIds: [],
    };
    // 取り消しの対象（履歴）から外れて、どこでも使われなくなった画像を消す
    const unused = unusedPhotoIds(this.storedPhotoIds, [d.state, ...d.history.map((h) => h.state)]);
    for (const id of unused) this.storedPhotoIds.delete(id);
    meta.photoIds = [...this.storedPhotoIds];
    const entries: Record<string, unknown> = { state: d.state, logs: d.logs, meta };
    for (const h of toWrite) entries[histKey(h.id)] = h.state;
    await this.ctx.storage.put(entries);
    if (toDelete.length > 0) await this.ctx.storage.delete(toDelete.map(histKey));
    if (unused.length > 0) await this.ctx.storage.delete(unused.map(photoKey));
    this.storedHistoryIds = currentIds;
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, PLAYER_SAVE_DELAY);
  }

  // ---------- 接続 ----------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/avatar/")) return this.getPhoto(url.pathname.slice("/avatar/".length));
    if (url.pathname === "/api/avatar") return this.putPhoto(request, url);
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket で接続してください", { status: 426 });
    }
    const role = url.searchParams.get("role");
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    const reject = (reason: Extract<ServerMessage, { type: "rejected" }>["reason"]) => {
      server.accept();
      this.send(server, { type: "rejected", reason });
      server.close(4000, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    let attachment: Attachment;
    if (role === "player") {
      const userId = url.searchParams.get("id") ?? "";
      if (!this.session.state.users[userId]) return reject("unknown_user");
      attachment = { role: "player", userId };
    } else if (role === "admin" || role === "screen") {
      // ADMIN_KEY が未設定なら管理画面には入れない
      if (!this.env.ADMIN_KEY || url.searchParams.get("key") !== this.env.ADMIN_KEY) return reject("bad_key");
      attachment = { role };
    } else {
      return reject("bad_role");
    }

    this.ctx.acceptWebSocket(server, [attachment.role]);
    server.serializeAttachment(attachment);
    // 接続直後に現在の状態を丸ごと送る（再接続時の復元もこれで行う）
    this.sendView(server, attachment);
    if (attachment.role === "player") this.scheduleBroadcast(); // 管理画面のオンライン表示を更新
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return this.send(ws, { type: "error", message: "メッセージを読み取れませんでした" });
    }
    if (msg.type === "ping") return this.send(ws, { type: "pong" });
    if (msg.type !== "command") return;

    const att = ws.deserializeAttachment() as Attachment;
    // 画像の付け替えは、アップロード（/api/avatar）を受けたときにサーバーの中だけで行う
    if (msg.command?.type === "user/setPhoto") {
      return this.send(ws, { type: "error", message: "プロフィール画像は管理画面のユーザー一覧から設定してください", requestId: msg.requestId });
    }
    const actor: Actor =
      att.role === "player" ? { role: "player", userId: att.userId! } : att.role === "admin" ? { role: "admin" } : { role: "screen" };

    try {
      this.session.dispatch(actor, msg.command);
    } catch (e) {
      const message = e instanceof GameError ? e.message : "コマンドを処理できませんでした";
      if (!(e instanceof GameError)) console.error(e);
      return this.send(ws, { type: "error", message, requestId: msg.requestId });
    }

    if (msg.command.type.startsWith("reset/")) {
      // リセット：保存先のデータベースを丸ごと削除してから、残すデータだけを保存し直す
      // （行を消すだけではファイルの空き領域に消したデータの中身が残るため。
      //   SQLite の secure_delete や VACUUM は Durable Object では使えない）
      // 残っているユーザーのプロフィール画像は、削除の前に読み出して保存し直す
      // （リセットでは取り消し用の履歴も消えるので、今の状態で使われている画像だけを残す）
      const keep = await this.ctx.storage.get<PhotoBlob>([...photoIdsInUse([this.session.state])].map(photoKey));
      await this.ctx.storage.deleteAll();
      this.storedHistoryIds = [];
      this.storedPhotoIds = new Set([...keep.keys()].map((k) => k.slice("photo:".length)));
      if (keep.size > 0) await this.ctx.storage.put(Object.fromEntries(keep));
      await this.save();
    } else if (actor.role === "admin") {
      await this.save();
    } else {
      this.scheduleSave();
    }
    this.closeDeletedUsers();
    this.scheduleBroadcast();
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code);
    } catch {
      // すでに閉じている
    }
    this.scheduleBroadcast();
  }

  async webSocketError(): Promise<void> {
    this.scheduleBroadcast();
  }

  // ---------- プロフィール画像 ----------

  /** 画像を返す。番号は推測できない文字列なので、番号を知っている人（画面に表示された人）だけが取得できる */
  private async getPhoto(id: string): Promise<Response> {
    if (!PHOTO_ID.test(id)) return new Response("Not found", { status: 404 });
    const photo = await this.ctx.storage.get<PhotoBlob>(photoKey(id));
    if (!photo) return new Response("Not found", { status: 404 });
    return new Response(photo.data, {
      headers: {
        "Content-Type": photo.type,
        // 番号は画像ごとに変わるので、ずっとキャッシュしてよい
        "Cache-Control": "public, max-age=31536000, immutable",
        // 画像として以外は解釈させない
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  }

  /**
   * 画像の設定（POST）・削除（DELETE）。管理キーが必要
   * POST /api/avatar?userId=… 本文は画像そのもの（PNG / JPEG / WebP、PHOTO_MAX_BYTES＝30KB まで）
   */
  private async putPhoto(request: Request, url: URL): Promise<Response> {
    const json = (status: number, body: object) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    if (!this.env.ADMIN_KEY || request.headers.get("X-Admin-Key") !== this.env.ADMIN_KEY) return json(403, { error: "管理キーが違います" });
    if (request.method !== "POST" && request.method !== "DELETE") return json(405, { error: "この操作には対応していません" });
    const userId = url.searchParams.get("userId") ?? "";
    const user = this.session.state.users[userId];
    if (!user) return json(404, { error: `ユーザー「${userId}」は存在しません` });

    let photo: string | null = null;
    if (request.method === "POST") {
      const tooLarge = () => json(413, { error: `画像が大きすぎます（${Math.round(PHOTO_MAX_BYTES / 1024)}KBまで）。管理画面から選び直すと、自動で縮小されます` });
      const declared = Number(request.headers.get("Content-Length") ?? "0");
      if (declared > PHOTO_MAX_BYTES) return tooLarge();
      // 大きさの申告（Content-Length）がない送り方でも、上限を超えた時点で読むのをやめる
      const data = await readAtMost(request, PHOTO_MAX_BYTES);
      if (data === null) return tooLarge();
      if (data.byteLength === 0) return json(400, { error: "画像が空です" });
      // 申告された形式は信用せず、ファイルの先頭を見て判定する（SVG など、スクリプトを含められる形式は受け付けない）
      const type = sniffImageType(new Uint8Array(data));
      if (!type) return json(415, { error: "PNG・JPEG・WebP の画像を選んでください" });
      photo = crypto.randomUUID().replaceAll("-", "");
      await this.ctx.storage.put(photoKey(photo), { type, data } satisfies PhotoBlob);
    }

    try {
      this.session.dispatch({ role: "admin" }, { type: "user/setPhoto", userId, photo });
    } catch (e) {
      if (photo) await this.ctx.storage.delete(photoKey(photo));
      return json(400, { error: e instanceof GameError ? e.message : "画像を設定できませんでした" });
    }
    if (photo) this.storedPhotoIds.add(photo);
    // 置き換え・削除した古い画像は、取り消しで戻せる間は残し、戻せなくなったら save() で消す
    await this.save();
    this.scheduleBroadcast();
    return json(200, { photo });
  }

  // ---------- 送信 ----------

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // 切断済みの接続は無視する
    }
  }

  private onlineUserIds(): Set<UserId> {
    const ids = new Set<UserId>();
    for (const ws of this.ctx.getWebSockets("player")) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.userId && ws.readyState === WebSocket.OPEN) ids.add(att.userId);
    }
    return ids;
  }

  private buildView(att: Attachment, cache: Map<string, View | null>): View | null {
    const key = att.role === "player" ? `player:${att.userId}` : att.role;
    if (cache.has(key)) return cache.get(key)!;
    let view: View | null;
    if (att.role === "player") view = buildPlayerView(this.session.state, att.userId!);
    else if (att.role === "screen") view = buildScreenView(this.session.state);
    else view = buildAdminView(this.session, this.onlineUserIds());
    cache.set(key, view);
    return view;
  }

  private sendView(ws: WebSocket, att: Attachment, cache = new Map<string, View | null>()): void {
    let view: View | null;
    try {
      view = this.buildView(att, cache);
    } catch (e) {
      // 画面データを作れなくても接続は切らない（切ると再接続を繰り返すだけになり、原因も画面に出ない）
      console.error("画面データを作れませんでした", e);
      this.send(ws, { type: "error", message: "サーバーで画面データを作れませんでした。開発者に連絡してください" });
      return;
    }
    if (view) this.send(ws, { type: "view", view });
  }

  private scheduleBroadcast(): void {
    if (this.broadcastTimer) return;
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.broadcast();
    }, BROADCAST_DELAY);
  }

  /** 全接続に、それぞれの役割に合わせた最新データを送る */
  private broadcast(): void {
    const cache = new Map<string, View | null>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att) this.sendView(ws, att, cache);
    }
  }

  /** 削除されたユーザーの接続を切る */
  private closeDeletedUsers(): void {
    for (const ws of this.ctx.getWebSockets("player")) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.userId && !this.session.state.users[att.userId]) {
        this.send(ws, { type: "rejected", reason: "deleted" });
        ws.close(4001, "deleted");
      }
    }
  }
}
