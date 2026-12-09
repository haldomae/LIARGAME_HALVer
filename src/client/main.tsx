import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./debug.css";

// URLで役割を分ける： / = プレイヤー、/admin = 管理画面、/screen = 投影用
// 画面ごとにプログラムを分けて読み込む（参加者のスマホは、管理画面・投影用画面のプログラムを読み込まない）
const PlayerPage = lazy(() => import("./pages/PlayerPage").then((m) => ({ default: m.PlayerPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));
const ScreenPage = lazy(() => import("./pages/ScreenPage").then((m) => ({ default: m.ScreenPage })));

function App() {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "/admin") return <AdminPage />;
  if (path === "/screen") return <ScreenPage />;
  return <PlayerPage />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <App />
    </Suspense>
  </StrictMode>,
);
