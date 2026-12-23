// 負荷テスト兼・動作確認スクリプト
// 使い方: node scripts/loadtest.mjs [サーバーURL] [人数] [管理キー]
//   例: node scripts/loadtest.mjs http://localhost:5173 100 admin
//   本番では管理キーを画面やコマンド履歴に残さないよう、環境変数 LOADTEST_ADMIN_KEY で渡す
//       $env:LOADTEST_ADMIN_KEY = "本番のキー"; npm run loadtest -- https://liargame-halver.xxx.workers.dev 100
// 行うこと:
//   1. 管理者として接続し、テスト用ユーザー（lt001〜）がいなければ作成する
//   2. 全員がログイン用の ID でログインし、プレイヤーとして同時に接続する
//   3. 管理者が画面を切り替え、全員に届くまでの時間を測る（数回）
//   4. 短い間隔で更新を続けたとき（画面の切り替えを連続で送る）に、遅れがたまらないかを測る
//   5. 全員が切断して一斉に再接続したときの時間を測る
//   6. 後片付け：画面を元に戻し、このスクリプトが作ったテスト用ユーザーを削除する
import WebSocket from "ws";

const httpBase = (process.argv[2] ?? "http://localhost:5173").replace(/\/$/, "");
const base = httpBase.replace(/^http/, "ws");
const count = Number(process.argv[3] ?? 100);
const key = process.env.LOADTEST_ADMIN_KEY || process.argv[4] || "admin";
const ids = Array.from({ length: count }, (_, i) => `lt${String(i + 1).padStart(3, "0")}`);

function open(query) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base}/ws?${new URLSearchParams(query)}`);
    ws.latest = null;
    ws.viewCount = 0;
    ws.on("message", (data) => {
      const msg = JSON.parse(String(data));
      if (msg.type === "view") {
        ws.latest = msg.view;
        ws.viewCount++;
      }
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

/** 各接続に条件を満たす画面データが届いた時刻（ms）を返す */
async function waitFor(ws, predicate, timeout = 15_000) {
  if (ws.latest && predicate(ws.latest)) return Date.now();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      ws.off("msg", on);
      reject(new Error("タイムアウト"));
    }, timeout);
    const on = (msg) => {
      if (msg.type === "view" && predicate(msg.view)) {
        clearTimeout(t);
        ws.off("msg", on);
        resolve(Date.now());
      }
    };
    ws.on("msg", on);
  });
}

/** 全員に届くまでの時間の分布（中央値・95%・最大） */
async function measureAll(sockets, predicate, t0) {
  const times = (await Promise.all(sockets.map((p) => waitFor(p, predicate)))).map((t) => t - t0).sort((a, b) => a - b);
  const at = (q) => times[Math.min(times.length - 1, Math.floor(times.length * q))];
  return `中央値 ${at(0.5)} ms / 95% ${at(0.95)} ms / 最大 ${times[times.length - 1]} ms`;
}

async function loginAll(passwords) {
  return Promise.all(
    ids.map(async (id) => {
      const res = await fetch(`${httpBase}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: passwords.get(id) }) });
      const body = await res.json();
      if (!body.ok) throw new Error(`${id} のログインに失敗: ${body.error}`);
      return body.token;
    }),
  );
}

const admin = await open({ role: "admin", key, operator: "負荷テスト" });
await waitFor(admin, () => true);
const originalScreen = admin.latest.screen;
const existing = new Set(admin.latest.users.map((u) => u.id));
const created = ids.filter((id) => !existing.has(id));
console.log(`対象: ${httpBase} / ${count} 人 / 開始時の画面: ${originalScreen} / 登録済みの参加者: ${existing.size} 人`);

let players = [];
try {
  if (created.length) {
    send(admin, { type: "user/create", users: created.map((id) => ({ id, name: `テスト${id}`, loginId: `loadtest-${id}` })) });
    await waitFor(admin, (v) => ids.every((id) => v.users.some((u) => u.id === id)));
    console.log(`テスト用ユーザーを ${created.length} 人作成しました`);
  }

  // 管理画面のデータからログイン用の ID を受け取り、全員ログインする（ID は表示しない）
  const passwords = new Map(admin.latest.users.map((u) => [u.id, u.loginId]));
  let t0 = Date.now();
  const tokens = await loginAll(passwords);
  console.log(`${count} 人の同時ログイン: ${Date.now() - t0} ms`);

  t0 = Date.now();
  players = await Promise.all(tokens.map((token) => open({ role: "player", token })));
  console.log(`${count} 人の同時接続（最初の画面データまで）: ${await measureAll(players, () => true, t0)}`);

  // 画面の切り替え
  for (const screen of ["game2", "waiting", "game1", "game3", "waiting"]) {
    t0 = Date.now();
    send(admin, { type: "flow/setScreen", screen });
    console.log(`画面切り替え → ${screen}: ${await measureAll(players, (v) => v.screen === screen, t0)}`);
    await sleep(300);
  }

  // 短い間隔で更新を続ける（運営が続けて操作したとき）。全員に届く更新（画面の切り替え）を連続で送り、
  // 最後の更新が全員に届くまでの時間と、途中の画面データをどれだけ受け取ったかを測る
  const burst = 30;
  const before = players.map((p) => p.viewCount);
  t0 = Date.now();
  for (let i = 0; i < burst; i++) {
    send(admin, { type: "flow/setScreen", screen: i % 2 === 0 ? "game1" : "waiting" });
    await sleep(50);
  }
  send(admin, { type: "flow/setScreen", screen: "game2" });
  console.log(`連続更新 ${burst + 1} 回（50ms 間隔）→ 最後の更新が全員に届くまで: ${await measureAll(players, (v) => v.screen === "game2", t0)}`);
  const received = players.map((p, i) => p.viewCount - before[i]);
  console.log(`  この間に各参加者が受け取った画面データ: 最少 ${Math.min(...received)} 回 / 最多 ${Math.max(...received)} 回`);

  await waitFor(admin, (v) => v.users.filter((u) => u.online).length >= count);
  console.log(`管理画面のオンライン人数: ${admin.latest.users.filter((u) => u.online).length}`);

  // 全員が切断して一斉に再接続（会場の Wi-Fi が一瞬切れたときなど）
  for (const p of players) p.close();
  await sleep(1000);
  t0 = Date.now();
  players = await Promise.all(tokens.map((token) => open({ role: "player", token })));
  console.log(`${count} 人の一斉再接続: ${await measureAll(players, () => true, t0)}`);
} finally {
  // 後片付け：画面を元に戻し、作ったテスト用ユーザーを消す（元からいたテスト用ユーザーは残す）
  for (const p of players) p.close();
  if (admin.latest.screen !== originalScreen) {
    send(admin, { type: "flow/setScreen", screen: originalScreen });
    await waitFor(admin, (v) => v.screen === originalScreen).catch(() => console.log("画面を元に戻せませんでした。管理画面で確認してください"));
  }
  if (created.length) {
    for (const id of created) send(admin, { type: "user/delete", userId: id });
    await waitFor(admin, (v) => !v.users.some((u) => created.includes(u.id)), 30_000).then(
      () => console.log(`テスト用ユーザー ${created.length} 人を削除しました`),
      () => console.log("テスト用ユーザーを削除しきれませんでした。管理画面の参加者管理で lt で始まる人を確認してください"),
    );
  }
  admin.close();
}
console.log("完了");
process.exit(0);
