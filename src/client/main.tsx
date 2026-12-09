import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AdminPage } from "./pages/AdminPage";
import { PlayerPage } from "./pages/PlayerPage";
import { ScreenPage } from "./pages/ScreenPage";
import "./debug.css";

// URLで役割を分ける： / = プレイヤー、/admin = 管理画面、/screen = 投影用
function App() {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "/admin") return <AdminPage />;
  if (path === "/screen") return <ScreenPage />;
  return <PlayerPage />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
