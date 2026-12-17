// 負荷テスト兼・動作確認スクリプト
// 使い方: node scripts/loadtest.mjs [サーバーURL] [人数] [管理キー]
//   例: node scripts/loadtest.mjs http://localhost:5173 100 admin
//       node scripts/loadtest.mjs https://liargame-halver.xxx.workers.dev 100 本番のキー
// 行うこと:
//   1. 管理者として接続し、テスト用ユーザー（lt001〜）がいなければ作成する
//   2. 全員がログイン用の ID でログインし、プレイヤーとして同時に接続する
//   3. 管理者が画面を切り替え、全員に届くまでの時間を測る（数回）
import WebSocket from "ws";

const httpBase = (process.argv[2] ?? "http://localhost:5173").replace(/\/$/, "");
const base = httpBase.replace(/^http/, "ws");
const count = Number(process.argv[3] ?? 100);
const key = process.argv[4] ?? "admin";
const ids = Array.from({ length: count }, (_, i) => `lt${String(i + 1).padStart(3, "0")}`);

function open(query) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base}/ws?${new URLSearchParams(query)}`);
    ws.latest = null;
    ws.on("message", (data) => {
      const msg = JSON.parse(String(data));
      if (msg.type === "view") ws.latest = msg.view;
      if (msg.type === "error") console.log("エラー:", msg.message);
      if (msg.type === "rejected") reject(new Error(`接続拒否: ${msg.reason}`));
      ws.emit("msg", msg);
    });
    ws.on("open", () => resolve(ws));
    ws.on("error", reject);
  });
}

const send = (ws, command) => ws.send(JSON.stringify({ type: "command", command }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(ws, predicate, timeout = 10_000) {
  if (ws.latest && predicate(ws.latest)) return;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("タイムアウト")), timeout);
    const on = (msg) => {
      if (msg.type === "view" && predicate(msg.view)) {
        clearTimeout(t);
        ws.off("msg", on);
        resolve();
      }
    };
    ws.on("msg", on);
  });
}

const admin = await open({ role: "admin", key });
await waitFor(admin, () => true);
const existing = new Set(admin.latest.users.map((u) => u.id));
const missing = ids.filter((id) => !existing.has(id));
if (missing.length) {
  send(admin, { type: "user/create", users: missing.map((id) => ({ id, name: `テスト${id}`, loginId: `loadtest-${id}` })) });
  await waitFor(admin, (v) => ids.every((id) => v.users.some((u) => u.id === id)));
  console.log(`テスト用ユーザーを ${missing.length} 人作成しました`);
}

// 管理画面のデータからログイン用の ID を受け取り、全員ログインする（ID は表示しない）
const passwords = new Map(admin.latest.users.map((u) => [u.id, u.loginId]));
const tokens = await Promise.all(
  ids.map(async (id) => {
    const res = await fetch(`${httpBase}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: passwords.get(id) }) });
    const body = await res.json();
    if (!body.ok) throw new Error(`${id} のログインに失敗: ${body.error}`);
    return body.token;
  }),
);
let t0 = Date.now();
const players = await Promise.all(tokens.map((token) => open({ role: "player", token })));
await Promise.all(players.map((p) => waitFor(p, () => true)));
console.log(`${count} 人の接続: ${Date.now() - t0} ms`);

const screens = ["game2", "waiting", "game1", "waiting"];
for (const screen of screens) {
  t0 = Date.now();
  send(admin, { type: "flow/setScreen", screen });
  await Promise.all(players.map((p) => waitFor(p, (v) => v.screen === screen)));
  console.log(`画面切り替え → ${screen}: 全員に届くまで ${Date.now() - t0} ms`);
  await sleep(300);
}

await waitFor(admin, (v) => v.users.filter((u) => u.online).length >= count);
console.log(`管理画面のオンライン人数: ${admin.latest.users.filter((u) => u.online).length}`);

for (const ws of [admin, ...players]) ws.close();
console.log("完了");
process.exit(0);
