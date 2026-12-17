// サーバーとの接続（WebSocket）。画面のデザインを差し替えても、このファイルはそのまま使う
import { useCallback, useEffect, useRef, useState } from "react";
import type { Command } from "../../shared/commands";
import type { ClientMessage, ServerMessage } from "../../shared/protocol";
import type { View } from "../../shared/views";

export type ConnectionStatus = "connecting" | "open" | "reconnecting";
export type RejectReason = Extract<ServerMessage, { type: "rejected" }>["reason"];

export interface GameConnection<V extends View> {
  status: ConnectionStatus;
  /** サーバーから届いた最新の画面データ（まだ届いていなければ null） */
  view: V | null;
  /** 直近のエラー（数秒で消える） */
  error: string | null;
  /** 接続を拒否された理由（拒否されると再接続しない） */
  rejected: RejectReason | null;
  /**
   * コマンドを送る。サーバーが保存まで終えたら null、失敗したらエラーの文章で解決する
   * （quiet のときは、画面下のエラー表示を出さない。呼び出し側で表示するとき用）
   */
  send: (command: Command, options?: { quiet?: boolean }) => Promise<string | null>;
  /** サーバーの時刻 − 端末の時刻（ms）。タイマーの残り時間の計算に使う */
  clockOffset: number;
}

const PING_INTERVAL = 25_000;
/** コマンドの結果を待つ時間（ms） */
const REQUEST_TIMEOUT = 10_000;

/**
 * query が null の間は接続しない。切断されたら自動で再接続し、
 * 再接続のたびにサーバーから最新の状態が丸ごと届くので画面は自動で復元される
 */
export function useGameConnection<V extends View>(query: Record<string, string> | null): GameConnection<V> {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [view, setView] = useState<V | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<RejectReason | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  /** 送ったコマンドの結果待ち（requestId → 結果を返す関数） */
  const pendingRef = useRef(new Map<string, { resolve: (r: string | null) => void; quiet: boolean; timer: ReturnType<typeof setTimeout> }>());
  const queryKey = query ? new URLSearchParams(query).toString() : null;

  /** 送ったコマンドの結果を返す */
  function settle(requestId: string, result: string | null) {
    const p = pendingRef.current.get(requestId);
    if (!p) return;
    clearTimeout(p.timer);
    pendingRef.current.delete(requestId);
    p.resolve(result);
  }

  useEffect(() => {
    if (queryKey === null) return;
    let stopped = false;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    setRejected(null);

    const connect = () => {
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${protocol}://${location.host}/ws?${queryKey}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setStatus("open");
        pingTimer = setInterval(() => ws.send(JSON.stringify({ type: "ping" } satisfies ClientMessage)), PING_INTERVAL);
      };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data) as ServerMessage;
        if (msg.type === "view") {
          setView(msg.view as V);
          // 届くまでの時間の分だけ少しずれるが、タイマーの表示には十分
          if (typeof msg.at === "number") setClockOffset(msg.at - Date.now());
        }
        else if (msg.type === "ack") settle(msg.requestId, null);
        else if (msg.type === "error") {
          const p = msg.requestId ? pendingRef.current.get(msg.requestId) : undefined;
          if (!p?.quiet) setError(msg.message);
          if (msg.requestId) settle(msg.requestId, msg.message);
        }
        else if (msg.type === "rejected") {
          stopped = true;
          setRejected(msg.reason);
        }
      };
      ws.onclose = () => {
        clearInterval(pingTimer);
        // 結果が届かないまま切れた操作は、届いたか分からないので「確認してください」と返す
        for (const id of [...pendingRef.current.keys()]) settle(id, "通信が切れたため、操作の結果を確認できませんでした。画面の状態を確認してください");
        if (stopped) return;
        setStatus("reconnecting");
        retry += 1;
        retryTimer = setTimeout(connect, Math.min(1000 * retry, 5000));
      };
    };

    // スマホで画面を開き直したとき、切れていればすぐにつなぎ直す
    const onVisible = () => {
      if (document.visibilityState === "visible" && wsRef.current?.readyState === WebSocket.CLOSED && !stopped) {
        clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    setStatus("connecting");
    connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      document.removeEventListener("visibilitychange", onVisible);
      wsRef.current?.close();
    };
  }, [queryKey]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const send = useCallback((command: Command, options?: { quiet?: boolean }) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      const message = "接続中です。少し待ってからもう一度操作してください";
      if (!options?.quiet) setError(message);
      return Promise.resolve(message);
    }
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => settle(requestId, "サーバーからの応答がありません。画面の状態を確認してください"), REQUEST_TIMEOUT);
      pendingRef.current.set(requestId, { resolve, quiet: !!options?.quiet, timer });
      ws.send(JSON.stringify({ type: "command", command, requestId } satisfies ClientMessage));
    });
  }, []);

  return { status, view, error, rejected, send, clockOffset };
}
