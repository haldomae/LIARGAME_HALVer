import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { AdminPage } from "./pages/AdminPage";
import { PlayerPage } from "./pages/PlayerPage";
import { ScreenPage } from "./pages/ScreenPage";
import "./debug.css";

/**
 * 自動生成アバターの確認用ページ（/avatars）。開発環境（npm run dev）だけで使える。
 * 本番のビルドでは import.meta.env.DEV が false になり、ページのコードごと取り除かれる
 */
const AvatarPreviewPage = import.meta.env.DEV ? lazy(() => import("./pages/AvatarPreviewPage").then((m) => ({ default: m.AvatarPreviewPage }))) : null;

// URLで役割を分ける： / = プレイヤー、/admin = 管理画面、/screen = 投影用、/avatars = 自動生成アバターの確認用（開発環境のみ）
function App() {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "/admin") return <AdminPage />;
  if (path === "/screen") return <ScreenPage />;
  if (path === "/avatars" && AvatarPreviewPage) {
    return (
      <Suspense fallback={null}>
        <AvatarPreviewPage />
      </Suspense>
    );
  }
  return <PlayerPage />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
