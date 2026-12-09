// Durable Object「GameRoom」：全員が接続する部屋（1つだけ作る）
// - 状態は Session（engine/session.ts）が持ち、ここは通信と保存だけを担当する
// - WebSocket Hibernation API を使う（接続中でも処理がなければ休止でき、無料枠を節約できる）
import { DurableObject } from "cloudflare:workers";
import { DUPLICATE_WINDOW, REPEATABLE_COMMANDS } from "../shared/commands";
import type { ClientMessage, ServerMessage } from "../shared/protocol";
import type { Role, UserId } from "../shared/types";
import type { View } from "../shared/views";
import { keyMatches, normalizeOperator, type Actor } from "./engine/actor";
import { GameError } from "./engine/errors";
import { Session, type HistoryEntry, type SessionData } from "./engine/session";
import { normalizeState } from "./engine/state";
import { buildAdminView, buildPlayerView, buildScreenView } from "./engine/views";

/** 各接続に付けておく情報（休止から復帰しても残る） */
interface Attachment {
  role: Role;
  userId?: UserId;
  /** 管理画面で入力した操作者の名前（操作ログに残す） */
  operator?: string;
}

/** バックアップのファイル形式 */
const BACKUP_FORMAT = "hgt-backup";
/** 復元で受け付けるバックアップの大きさの上限（通常は 100KB 程度） */
const BACKUP_MAX_BYTES = 5 * 1024 * 1024;

interface Meta {
  seq: number;
  nextHistoryId: number;
  historyIds: number[];
  playerActedSinceAdmin: boolean;
}

/** 画面への一斉送信をまとめる間隔（ms）。投票が集中しても送信回数を抑える */
const BROADCAST_DELAY = 50;
/** 観戦モードへの送信の最短間隔（ms）。投票のたびに全員の観戦画面へ送らないよう、最大1秒に1回にまとめる */
const SPECTATOR_INTERVAL = 1000;

const histKey = (id: number) => `hist:${id}`;

export class GameRoom extends DurableObject<Env> {
  private session = new Session();
  private storedHistoryIds: number[] = [];
  /** 最後に保存した操作ログの番号（変わっていなければ、操作ログは書き直さない） */
  private savedLogSeq = -1;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private spectatorTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSpectatorSend = 0;
  /** 接続ごとに最後に送った画面データ（内容が同じなら送らない） */
  private lastSent = new WeakMap<WebSocket, string>();
  /** 直前に処理した管理者の操作（別の管理者が同じ操作をほぼ同時に送ったときの二重処理を防ぐ） */
  private lastAdminCommand: { key: string; at: number; operator?: string } | null = null;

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
    this.savedLogSeq = meta.seq;
  }

  /**
   * 今の状態を保存する。管理者の操作も参加者の操作（投票など）も、毎回すぐに保存する。
   * 保存が終わってから画面に反映するので、「投票済み」と表示された投票は、直後にサーバーが再起動しても消えない
   * （書き込み量を抑えるため、操作ログは変わったときだけ書き直す）
   */
  private async save(): Promise<void> {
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
    };
    const entries: Record<string, unknown> = { state: d.state, meta };
    if (d.seq !== this.savedLogSeq) entries.logs = d.logs;
    for (const h of toWrite) entries[histKey(h.id)] = h.state;
    await this.ctx.storage.put(entries);
    if (toDelete.length > 0) await this.ctx.storage.delete(toDelete.map(histKey));
    this.storedHistoryIds = currentIds;
    this.savedLogSeq = d.seq;
  }

  // ---------- 接続 ----------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/backup") return this.handleBackup(request);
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
    if (role === "player" || role === "spectator") {
      const userId = url.searchParams.get("id") ?? "";
      if (!this.session.state.users[userId]) return reject("unknown_user");
      attachment = { role, userId };
    } else if (role === "admin") {
      // ADMIN_KEY が未設定なら管理画面には入れない
      if (!this.isAdminKey(url.searchParams.get("key"))) return reject("bad_key");
      attachment = { role, operator: normalizeOperator(url.searchParams.get("operator")) };
    } else if (role === "screen") {
      // 会場モニターには中継画面専用のキー（SCREEN_KEY）を使う。管理キーでも見られる（管理者の確認用）
      const key = url.searchParams.get("key");
      if (!this.isScreenKey(key) && !this.isAdminKey(key)) return reject("bad_key");
      attachment = { role };
    } else {
      return reject("bad_role");
    }

    this.ctx.acceptWebSocket(server, [attachment.role]);
    server.serializeAttachment(attachment);
    // 接続直後に現在の状態を丸ごと送る（再接続時の復元もこれで行う）
    this.sendView(server, attachment);
    // 管理画面のオンライン表示（参加者・操作者）を更新
    if (attachment.role === "player" || attachment.role === "admin") this.scheduleBroadcast();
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
    // 観戦モードは見るだけ
    if (att.role === "spectator") return this.send(ws, { type: "error", message: "観戦モードでは操作できません", requestId: msg.requestId });
    const actor: Actor =
      att.role === "player"
        ? { role: "player", userId: att.userId! }
        : att.role === "admin"
          ? { role: "admin", ...(att.operator ? { operator: att.operator } : {}) }
          : { role: "screen" };

    // 管理者の同じ操作が短い間に2回届いたら、2回目は実行しない（連打・2人の同時操作による二重処理の防止）
    if (actor.role === "admin" && !REPEATABLE_COMMANDS.has(msg.command.type)) {
      const last = this.lastAdminCommand;
      if (last && last.key === JSON.stringify(msg.command) && Date.now() - last.at < DUPLICATE_WINDOW) {
        const who = last.operator && last.operator !== actor.operator ? `${last.operator} さんが` : "";
        return this.send(ws, {
          type: "error",
          message: `${who}直前に同じ操作を行ったため、二重に処理しないよう止めました。もう一度必要な場合は、画面を確認してから操作してください`,
          requestId: msg.requestId,
        });
      }
    }

    const snap = this.session.snapshot();
    try {
      this.session.dispatch(actor, msg.command);
    } catch (e) {
      const message = e instanceof GameError ? e.message : "コマンドを処理できませんでした";
      if (!(e instanceof GameError)) console.error(e);
      return this.send(ws, { type: "error", message, requestId: msg.requestId });
    }

    // 保存してから画面に反映する。保存に失敗したら操作の前に戻し、誰の画面にも反映しない
    // （「投票済み」と表示されたのに保存されていない、という状態を作らない）
    const reset = msg.command.type.startsWith("reset/");
    if (!(await this.persist(snap, reset))) {
      return this.send(ws, { type: "error", message: "サーバーへの保存に失敗したため、この操作は受け付けられませんでした。もう一度操作してください", requestId: msg.requestId });
    }
    // 成功した操作だけを覚える（失敗した操作は、直してすぐ送り直せるように）
    if (actor.role === "admin") this.lastAdminCommand = { key: JSON.stringify(msg.command), at: Date.now(), operator: actor.operator };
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

  /**
   * 操作の結果を保存する。失敗したら snap（操作の前）に戻して false を返す
   * reset のときは、保存先のデータベースを丸ごと削除してから、残すデータだけを保存し直す
   * （行を消すだけではファイルの空き領域に消したデータの中身が残るため。SQLite の secure_delete や VACUUM は Durable Object では使えない）
   */
  private async persist(snap: SessionData, reset: boolean): Promise<boolean> {
    try {
      if (reset) {
        await this.ctx.storage.deleteAll();
        this.storedHistoryIds = [];
        this.savedLogSeq = -1;
      }
      await this.save();
      return true;
    } catch (e) {
      console.error("保存に失敗しました", e);
      this.session.rollback(snap);
      // 途中まで書けている可能性があるので、次の保存では履歴と操作ログをすべて書き直す
      this.storedHistoryIds = [];
      this.savedLogSeq = -1;
      return false;
    }
  }

  // ---------- 鍵とバックアップ ----------

  private isAdminKey(key: string | null): boolean {
    return keyMatches(this.env.ADMIN_KEY, key);
  }

  /** 中継画面専用のキー（未設定なら、中継画面も管理キーでだけ見られる） */
  private isScreenKey(key: string | null): boolean {
    return keyMatches(this.env.SCREEN_KEY, key);
  }

  /**
   * バックアップ（管理キーが必要。ヘッダー X-Admin-Key で渡す）
   * - GET  /api/backup … 今の状態と操作ログを JSON で返す（管理画面からファイルに保存する）
   * - POST /api/backup … 保存した JSON から状態を戻す。今の状態は取り消し用の履歴に残るので「取り消す」で戻せる
   */
  private async handleBackup(request: Request): Promise<Response> {
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    if (!this.isAdminKey(request.headers.get("X-Admin-Key"))) return json(403, { error: "管理キーが違います" });
    const operator = normalizeOperator(decodeURIComponent(request.headers.get("X-Operator") ?? ""));

    if (request.method === "GET") {
      const d = this.session.data;
      return json(200, { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), state: d.state, logs: d.logs });
    }
    if (request.method !== "POST") return json(405, { error: "この操作には対応していません" });

    const declared = Number(request.headers.get("Content-Length") ?? "0");
    if (declared > BACKUP_MAX_BYTES) return json(413, { error: "ファイルが大きすぎます" });
    let body: { format?: unknown; exportedAt?: unknown; state?: unknown };
    try {
      const text = await request.text();
      if (text.length > BACKUP_MAX_BYTES) return json(413, { error: "ファイルが大きすぎます" });
      body = JSON.parse(text);
    } catch {
      return json(400, { error: "バックアップのファイルを読み取れませんでした" });
    }
    if (body?.format !== BACKUP_FORMAT) return json(400, { error: "このシステムのバックアップファイルではありません" });
    const label = typeof body.exportedAt === "string" ? new Date(body.exportedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) + " 保存" : "日時不明";
    const snap = this.session.snapshot();
    try {
      this.session.restore({ role: "admin", ...(operator ? { operator } : {}) }, body.state, label);
    } catch (e) {
      return json(400, { error: e instanceof GameError ? e.message : "復元できませんでした" });
    }
    if (!(await this.persist(snap, false))) return json(500, { error: "保存に失敗したため、復元しませんでした。もう一度お試しください" });
    this.closeDeletedUsers();
    this.scheduleBroadcast();
    return json(200, { ok: true });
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

  /** 管理画面を開いている操作者の名前（同じ名前は1つにまとめる） */
  private onlineOperators(): string[] {
    const names = new Set<string>();
    for (const ws of this.ctx.getWebSockets("admin")) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att && ws.readyState === WebSocket.OPEN) names.add(att.operator ?? "名前なし");
    }
    return [...names].sort((a, b) => a.localeCompare(b, "ja"));
  }

  private buildView(att: Attachment, cache: Map<string, View | null>): View | null {
    // 観戦モードは中継画面と同じデータ（新しい画面データは作らない）
    const key = att.role === "player" ? `player:${att.userId}` : att.role === "spectator" ? "screen" : att.role;
    if (cache.has(key)) return cache.get(key)!;
    let view: View | null;
    if (att.role === "player") view = buildPlayerView(this.session.state, att.userId!);
    else if (att.role === "screen" || att.role === "spectator") view = buildScreenView(this.session.state);
    else view = buildAdminView(this.session, this.onlineUserIds(), this.onlineOperators());
    cache.set(key, view);
    return view;
  }

  /**
   * 画面データを送る。onlyIfChanged のときは、前に送った内容と同じなら送らない（不要な通信と再描画を減らす）
   * 文字列にする処理も、同じ役割の接続どうしで使い回す
   */
  private sendView(ws: WebSocket, att: Attachment, cache = new Map<string, View | null>(), json = new Map<string, string>(), onlyIfChanged = false): void {
    let view: View | null;
    try {
      view = this.buildView(att, cache);
    } catch (e) {
      // 画面データを作れなくても接続は切らない（切ると再接続を繰り返すだけになり、原因も画面に出ない）
      console.error("画面データを作れませんでした", e);
      this.send(ws, { type: "error", message: "サーバーで画面データを作れませんでした。開発者に連絡してください" });
      return;
    }
    if (!view) return;
    const key = att.role === "player" ? `player:${att.userId}` : att.role === "spectator" ? "screen" : att.role;
    let text = json.get(key);
    if (text === undefined) {
      text = JSON.stringify(view);
      json.set(key, text);
    }
    if (onlyIfChanged && this.lastSent.get(ws) === text) return;
    this.lastSent.set(ws, text);
    try {
      // 画面データの文字列を使い回し、送った時刻だけを付け足す
      ws.send(`{"type":"view","at":${Date.now()},"view":${text}}`);
    } catch {
      // 切断済みの接続は無視する
    }
  }

  private scheduleBroadcast(): void {
    if (this.broadcastTimer) return;
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.broadcast();
    }, BROADCAST_DELAY);
  }

  /**
   * 全接続に、それぞれの役割に合わせた最新データを送る（内容が変わった接続にだけ）
   * 観戦モードは最大1秒に1回にまとめる（間に合わなかった分は、少し後にまとめて送る）
   */
  private broadcast(): void {
    const cache = new Map<string, View | null>();
    const json = new Map<string, string>();
    const now = Date.now();
    const spectatorsDue = now - this.lastSpectatorSend >= SPECTATOR_INTERVAL;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att) continue;
      if (att.role === "spectator" && !spectatorsDue) continue;
      this.sendView(ws, att, cache, json, true);
    }
    if (spectatorsDue) this.lastSpectatorSend = now;
    else if (!this.spectatorTimer) {
      this.spectatorTimer = setTimeout(() => {
        this.spectatorTimer = null;
        this.broadcastSpectators();
      }, SPECTATOR_INTERVAL - (now - this.lastSpectatorSend));
    }
  }

  private broadcastSpectators(): void {
    const cache = new Map<string, View | null>();
    const json = new Map<string, string>();
    for (const ws of this.ctx.getWebSockets("spectator")) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att) this.sendView(ws, att, cache, json, true);
    }
    this.lastSpectatorSend = Date.now();
  }

  /** 削除されたユーザーの接続を切る */
  private closeDeletedUsers(): void {
    for (const ws of [...this.ctx.getWebSockets("player"), ...this.ctx.getWebSockets("spectator")]) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.userId && !this.session.state.users[att.userId]) {
        this.send(ws, { type: "rejected", reason: "deleted" });
        ws.close(4001, "deleted");
      }
    }
  }
}
