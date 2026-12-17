// Worker の入口。/ws への接続と /api/backup（バックアップ）・/api/login（参加者のログイン）を Durable Object「GameRoom」へ渡す
// 画面のファイル（SPA）は Cloudflare の静的アセット配信が返す（wrangler.jsonc の assets）
export { GameRoom } from "./room";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/ws" || url.pathname === "/api/backup" || url.pathname === "/api/login" || url.pathname === "/api/logout") {
      // 全員を同じ部屋（"main"）に入れる
      return env.GAME_ROOM.getByName("main").fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
