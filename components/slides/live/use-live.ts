"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  LIVE_ERRORS,
  LIVE_NAMESPACE,
  SOCKET_PATH,
  type Ack,
  type AudienceSnapshot,
  type ClientToServerEvents,
  type HostSnapshot,
  type LiveHandshake,
  type ServerToClientEvents,
} from "@/lib/live/protocol";

export type LiveClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "failed";

const ERROR_TEXT: Record<string, string> = {
  [LIVE_ERRORS.unauthorized]: "Tu sesión expiró. Vuelve a iniciar sesión.",
  [LIVE_ERRORS.notFound]: "No hay una sesión en vivo activa con ese código.",
  [LIVE_ERRORS.ended]: "La sesión terminó.",
  [LIVE_ERRORS.notEnrolled]: "Esta sesión es solo para los estudiantes inscritos en la materia.",
};

export function liveErrorText(code: string | null): string | null {
  if (!code) return null;
  return ERROR_TEXT[code] ?? "No se pudo conectar con la sesión en vivo.";
}

type AckData<E extends keyof ClientToServerEvents> = Parameters<ClientToServerEvents[E]> extends [...unknown[], Ack<infer T> | undefined]
  ? T
  : never;

/**
 * One Socket.IO connection to the live namespace. Authentication rides on
 * the httpOnly cookies; for students, a rejected handshake first tries the
 * same silent refresh as `studentFetch` (access tokens last 15 minutes)
 * before giving up.
 */
function useLiveSocket<S>(handshake: LiveHandshake | null, stateEvent: "host:state" | "audience:state", onRefusedLogin?: () => void) {
  const [snapshot, setSnapshot] = useState<S | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const socketRef = useRef<LiveClientSocket | null>(null);
  const refusedRef = useRef(onRefusedLogin);
  refusedRef.current = onRefusedLogin;
  const key = handshake ? JSON.stringify(handshake) : null;

  useEffect(() => {
    if (!key) return;
    const auth = JSON.parse(key) as LiveHandshake;
    const socket: LiveClientSocket = io(LIVE_NAMESPACE, { path: SOCKET_PATH, auth, reconnectionDelayMax: 4000 });
    socketRef.current = socket;
    let refreshed = false;

    socket.on("connect", () => {
      setStatus("connected");
      setError(null);
    });
    socket.on("disconnect", () => setStatus("reconnecting"));
    socket.on("connect_error", async (err) => {
      // Middleware rejections stop the client; transport errors keep retrying on their own.
      if (socket.active) {
        setStatus("reconnecting");
        return;
      }
      if (err.message === LIVE_ERRORS.unauthorized && auth.role === "audience" && !refreshed) {
        refreshed = true;
        const ok = await fetch("/api/student/auth/refresh", { method: "POST" }).then((r) => r.ok).catch(() => false);
        if (ok) {
          socket.connect();
          return;
        }
        refusedRef.current?.();
      }
      setStatus("failed");
      setError(err.message);
    });
    socket.on(stateEvent as "host:state", (snap: HostSnapshot | AudienceSnapshot) => {
      refreshed = false;
      setClockOffset(snap.serverNow - Date.now());
      setSnapshot(snap as S);
      if (snap.ended) setEnded(true);
    });
    socket.on("session:ended", () => setEnded(true));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [key, stateEvent]);

  /** Emits an event with an acknowledgement; rejects with the server's message. */
  const request = useCallback(<E extends keyof ClientToServerEvents>(event: E, payload: Parameters<ClientToServerEvents[E]>[0]): Promise<AckData<E>> => {
    return new Promise((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        reject(new Error("Sin conexión con la sesión. Reintentando…"));
        return;
      }
      const emit = socket.timeout(60_000).emit as unknown as (event: string, payload: unknown, cb: (err: Error | null, res: { ok: boolean; data?: unknown; error?: string }) => void) => void;
      emit.call(socket, event, payload, (err, res) => {
        if (err) reject(new Error("El servidor no respondió a tiempo."));
        else if (!res?.ok) reject(new Error(res?.error ?? "Error."));
        else resolve(res.data as AckData<E>);
      });
    });
  }, []);

  const send = useCallback(<E extends keyof ClientToServerEvents>(event: E, ...args: Parameters<ClientToServerEvents[E]>) => {
    (socketRef.current?.emit as unknown as (e: string, ...a: unknown[]) => void)?.call(socketRef.current, event, ...args);
  }, []);

  return { snapshot, status, error, ended, clockOffset, request, send };
}

export function useLiveHost(sessionId: string) {
  return useLiveSocket<HostSnapshot>({ role: "host", sessionId }, "host:state");
}

export function useLiveAudience(code: string, onRefusedLogin: () => void) {
  return useLiveSocket<AudienceSnapshot>({ role: "audience", code }, "audience:state", onRefusedLogin);
}
