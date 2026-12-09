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
  send: (command: Command) => void;
  /** サーバーの時刻 − 端末の時刻（ms）。タイマーの残り時間の計算に使う */
  clockOffset: number;
}

const PING_INTERVAL = 25_000;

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
  const queryKey = query ? new URLSearchParams(query).toString() : null;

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
        else if (msg.type === "error") setError(msg.message);
        else if (msg.type === "rejected") {
          stopped = true;
          setRejected(msg.reason);
        }
      };
      ws.onclose = () => {
        clearInterval(pingTimer);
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

  const send = useCallback((command: Command) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("接続中です。少し待ってからもう一度操作してください");
      return;
    }
    ws.send(JSON.stringify({ type: "command", command } satisfies ClientMessage));
  }, []);

  return { status, view, error, rejected, send, clockOffset };
}
