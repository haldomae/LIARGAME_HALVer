# 設計

## 構成

```
スマホ / 管理画面 / 投影用画面（React の SPA）
        │  WebSocket  /ws?role=...
        ▼
Cloudflare Worker（src/server/index.ts）
        │  全員を同じ部屋 "main" へ
        ▼
Durable Object「GameRoom」（src/server/room.ts）  … 通信と保存だけを担当
        │
        ▼
エンジン（src/server/engine/）                     … ゲームの処理はすべてここ
  Session  → applyCommand → 各モジュール（core/ と games/）
  views.ts → 役割ごとの「画面データ」を作る
```

| 技術 | 用途 |
|---|---|
| TypeScript | フロント・サーバー共通 |
| React + Vite | 画面（SPA） |
| Cloudflare Workers + Durable Objects（無料プラン） | サーバー・リアルタイム通信・保存 |
| @cloudflare/vite-plugin | `npm run dev` でフロントとサーバーをまとめてローカル実行 |
| Vitest | エンジンのテスト |

## データの流れ

1. クライアントが操作を **コマンド**（`src/shared/commands.ts`）として送る
2. GameRoom が接続の役割から **Actor**（admin / player / screen）を決め、`Session.dispatch` に渡す
3. エンジンが状態のコピーを書き換える。ルール違反なら `GameError` を投げ、状態は変わらない
4. 成功したら保存し、全接続に **役割ごとの画面データ**（`src/shared/views.ts`）を送り直す
   - 送信は 50ms ごとにまとめる（投票が集中しても送信回数を抑える）
   - 画面データには、その人に見せてよい情報だけを入れる

**画面はサーバーから届いたデータを描画するだけ**にする。ゲームの判定や計算をフロントに書かない。
こうしておくと、Figma のデザインで画面を作り直してもサーバー側は変更不要になる。

### 接続

| 役割 | URL | 認証 |
|---|---|---|
| プレイヤー | `/ws?role=player&id=<ユーザーID>` | 登録済みのIDか |
| 管理者 | `/ws?role=admin&key=<ADMIN_KEY>` | 管理キー |
| 投影用 | `/ws?role=screen&key=<ADMIN_KEY>` | 管理キー |

- 接続直後に、現在の画面データが丸ごと届く。再接続時の復元もこれで行う
- 不明なIDなどは `rejected` を送って切断する（クライアントは再接続しない）
- 切断されたらクライアントが自動で再接続する（1秒→最大5秒間隔、画面を開き直したときは即時）
- 25秒ごとの ping には Durable Object を起こさずに自動応答する（無料枠の節約）

## 状態と保存

- 状態はすべて `RootState`（`src/server/engine/state.ts`）の1つのオブジェクトにまとめる
  - 100人規模なのでテーブルに分けず、JSON として Durable Object のストレージに保存する
- メダルが有効かどうかは保存しない。**メダルの持ち主の状態（有効・敗退）から毎回判定する**
  - 敗退を取り消せば、グレーアウトも自動で戻る
- **保存データの互換**：読み込み時に `normalizeState`（`state.ts`）で足りない項目を初期値で補う
  - 機能追加で `RootState` に項目を足しても、本番の保存データ（古い形）をそのまま読める
  - 項目を足すときは `create*State()` に初期値を書く。項目の**名前や意味を変える**ときは補うだけでは足りないので、`normalizeState` に変換を書く
- **デプロイ時のコード切り替え**：`wrangler.jsonc` の `code_update_strategy` を `immediate` にしている
  - 標準（deferred）では、接続中の Durable Object は最大5分古いコードのまま動く。再接続が続くと休止できず、5分間ずっと古いままになる
  - immediate ならデプロイ直後に全接続が一度切れ、自動再接続で新しいコードにつながる。**イベント本番中のデプロイは避ける**
- **リセット時のデータの削除**：保存先（Durable Object の SQLite）を `deleteAll()` で丸ごと消してから、残すデータだけを保存し直す
  - 行の削除だけではファイルの空き領域に消したデータの中身が残るため。SQLite の `secure_delete` や `VACUUM` は Durable Object では使えない（`SQLITE_AUTH`）
  - 取り消し用の履歴にも消したデータが残らないよう、リセットでは履歴を空にする（リセットは取り消せない）
  - ※ Cloudflare は SQLite の Durable Object について、過去30日の任意の時点に戻せるバックアップ（Point-in-time recovery）を自動で持っている。アプリからは消せない
- **プロフィール画像**：画像の本体は状態（`RootState`）に入れず、ストレージの `photo:<番号>` に別に保存する
  - 状態は操作ごとに複製し、取り消し用の履歴にも残るため。状態にはユーザーごとの番号（`avatar.photo`）だけを持つ
  - 設定・削除は HTTP（`POST` / `DELETE /api/avatar?userId=…`、ヘッダー `X-Admin-Key`）。受け取った Durable Object が保存してから、内部で `user/setPhoto` を実行する（WebSocket からは送れない）
  - 取得は `GET /avatar/<番号>`。番号は推測できない32桁の16進数で、画面に表示された人だけが知っている。`nosniff`・`CSP: sandbox` を付けて返す
  - 画像の本体は WebSocket では送らない。画面データには番号（`avatar.photo`）だけを入れ、画像は `<img>`（`loading="lazy"`）で別に取得する
  - 番号は画像を設定し直すたびに変わるので、`Cache-Control: immutable`（1年）でブラウザに保存させる。
    変更・削除すると画面データの番号が変わり、新しい画像（または自動生成のアバター）が表示される（キャッシュを消す操作は要らない）
  - アップロードは 30KB まで（`PHOTO_MAX_BYTES`、`src/shared/photo.ts`）。本文は上限を超えた時点で読むのをやめる（`readAtMost`）
  - 保存のたびに、今の状態と取り消し用の履歴のどれでも使われていない画像を消す（`unusedPhotoIds`、`src/server/photo.ts`）。
    保存している画像の番号は `meta.photoIds` に持つ。リセット時は残るユーザーの画像だけを保存し直す
- 保存のタイミング
  - 管理者の操作：すぐ保存
  - プレイヤーの操作：2秒ごとにまとめて保存（書き込み回数を抑える）

## 取り消し（undo）

- 管理者の操作のたびに、直前の状態を履歴に残す（最大30件）
- 取り消すと、状態を丸ごと直前に戻す
- **直前の管理者の操作の後にプレイヤーが操作していたら、取り消しできない**
  （丸ごと戻すと、その間の投票なども消えてしまうため）。その場合は個別の操作で修正する

## ゲームの追加・実装の手順

見本は `src/server/engine/games/game2.ts`（密輸ゲーム）。

1. `src/shared/games/gameN.ts`：コマンドと画面データの型を定義する
2. `src/server/engine/games/gameN.ts`：`GameModule` を実装する
   - 状態の型と初期値（`createGameNState`）
   - `handle`：コマンドの処理。権限は `requireAdmin` / `requirePlayer` で確認する
   - `playerView` / `screenView` / `adminView`：見せてよい情報だけを返す
3. `src/server/engine/games/gameN.test.ts`：テストを書く
4. 画面（デバッグ用）：`src/client/pages/` に動作確認用の最低限の表示と操作を追加する

ゲームの中身は各ファイルに閉じているので、2人で別々のゲームを担当すれば衝突しにくい。
共通のファイル（`shared/commands.ts`、`state.ts`、`views.ts`、`apply.ts`）への追加は小さく保つ。

## 無料枠についての注意

- Workers / Durable Objects の無料枠は日次で、00:00 UTC（日本時間 9:00）にリセットされる
- 本番前に `npm run loadtest` で100人の同時接続を確認する
