/**
 * Custom Node server: Next.js plus the Socket.IO server of live presentations
 * on the same port (one Railway service, one origin — the browser's cookies
 * reach the WebSocket handshake without CORS).
 *
 *   npm run dev     → tsx server.ts            (Next dev + HMR)
 *   npm run start   → tsx server.ts --prod     (after `next build`)
 *
 * `next dev` / `next start` still work (`npm run dev:next`), only without live
 * sessions: the audience and projector pages then show "sin conexión".
 */
import { createServer } from "node:http";

const production = process.argv.includes("--prod") || process.env.NODE_ENV === "production";
if (production) (process.env as Record<string, string>).NODE_ENV = "production";

async function main() {
  // Loaded after NODE_ENV is settled: React and Next pick their build from it.
  const { default: next } = await import("next");
  const { attachLiveServer } = await import("./lib/live/server/attach");

  const port = Number(process.env.PORT) || 3000;
  // Not $HOSTNAME: inside containers it is the container id, not an address to bind.
  const hostname = process.env.BIND_HOST || "0.0.0.0";
  const app = next({ dev: !production, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const upgrade = app.getUpgradeHandler();

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error("[server]", e);
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
  });

  attachLiveServer(server);

  // Socket.IO answers its own upgrades; every other one (HMR in dev) goes to Next.
  server.on("upgrade", (req, socket, head) => {
    if (req.url?.startsWith("/socket.io")) return;
    upgrade(req, socket, head).catch(() => socket.destroy());
  });

  server.listen(port, hostname, () => {
    console.log(`> Listo en http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port} (${production ? "producción" : "desarrollo"}, sesiones en vivo activas)`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
