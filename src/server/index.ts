// Worker の入口。/ws への接続とプロフィール画像の取得・設定を Durable Object「GameRoom」へ渡す
// 画面のファイル（SPA）は Cloudflare の静的アセット配信が返す（wrangler.jsonc の assets）
export { GameRoom } from "./room";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // /ws：接続、/avatar/<番号>：プロフィール画像の取得、/api/avatar：プロフィール画像の設定・削除（管理者）
    if (url.pathname === "/ws" || url.pathname.startsWith("/avatar/") || url.pathname === "/api/avatar") {
      // 全員を同じ部屋（"main"）に入れる
      return env.GAME_ROOM.getByName("main").fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
