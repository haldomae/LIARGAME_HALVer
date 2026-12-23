# 停止と復旧の手順

イベントは 2026年12月に終了し、公開していたサーバーは停止する（Cloudflare 上のリソースは削除する）。
コードとマスターデータはこのリポジトリに残してあり、下の手順でもう一度公開できる。

## 残しているもの・残していないもの

| 種類 | 場所 |
|---|---|
| 画面・サーバー・ゲームの処理 | `src/` |
| Cloudflare の構成（Worker・Durable Object） | `wrangler.jsonc` |
| マスターデータ（ルールの文章・初期メダル・得点・金額の表示・各ゲームの設定） | `restore/master-data.json` |
| 要件・設計 | `docs/requirements.md`・`docs/architecture.md` |
| デプロイの仕組み（手動実行だけ） | `.github/workflows/deploy.yml` |

`restore/master-data.json` は、2026-12-23 に本番で「すべてのデータと設定をリセット」した後に保存したもの。中身はコードの初期設定と同じ。

**残していないもの**：参加者（名前・ログイン ID）、メダルの保有と取引、投票・対戦の記録、順位、操作ログ。
リポジトリは公開されているので、**これらを含むバックアップのファイルは絶対にコミットしない**。

## 構成

Cloudflare で使うのは Worker `liargame-halver` の1つだけ。

- DB は別に用意しない。保存先は Worker に付く Durable Object（`GameRoom`。中身は SQLite）で、最初のデプロイのときに自動で作られる
- D1・KV・R2・独自ドメインは使わない。公開 URL は `https://liargame-halver.<サブドメイン>.workers.dev`

## 復旧の手順

### 1. ローカルで動かす

Node.js 22 以上を入れて、次を実行する（`npm install` ではなく `npm ci`。`package-lock.json` に記録した版がそのまま入る）。

```bash
npm ci
cp .dev.vars.example .dev.vars
npm run typecheck
npm test
npm run dev
```

http://localhost:5173/admin を開き、管理キー `admin` で入れることを確かめる。

### 2. GitHub に Cloudflare の情報を登録する

［Settings］→［Secrets and variables］→［Actions］に登録する。停止のときにトークンを無効にしているので、前の値が残っていても作り直す。

| 名前 | 値 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare の［My Profile］→［API Tokens］で、テンプレート「Edit Cloudflare Workers」から作ったトークン |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare のアカウント ID |
| `ADMIN_KEY` | 管理画面に入るキー（`admin` 以外の、推測されにくい新しい値） |
| `SCREEN_KEY` | 任意 |

Cloudflare で `workers.dev` のサブドメインが未登録なら、先に登録する。

### 3. デプロイする

自動デプロイは止めてあるので、GitHub の［Actions］→［Deploy］→［Run workflow］で実行する。コマンドなら次のとおり。

```bash
gh workflow run deploy.yml --ref master
gh run watch
```

このあと master へのマージで自動デプロイする運用に戻すなら、`.github/workflows/deploy.yml` の `on:` に次を足す。

```yaml
  push:
    branches: [master]
```

`CLAUDE.md` と `README.md` の「自動デプロイは停止中」の記載も直す。

### 4. マスターデータを戻す

1. 公開した URL の `/admin` を開き、`ADMIN_KEY` に登録したキーで入る
2. ［バックアップ・復元］→［ファイルから復元］で `restore/master-data.json` を選ぶ
3. ［イベント設定］などで、ルールの文章・初期メダルの枚数・各ゲームの設定が戻ったことを確かめる

復元は、その時点の状態をすべて置き換える。**参加者を登録する前に行う**こと。

### 5. 参加者を登録して確かめる

1. ［参加者管理］で参加者（表示名と ID）を登録する
2. スマホで `/` を開き、登録した ID でログインできることを確かめる
3. `/screen`（中継画面）を開き、管理画面で画面を切り替えると全員の画面が変わることを確かめる
4. 本番の前に、100人の同時接続を確かめる（`docs/architecture.md` の「無料枠についての注意」）

## 停止の手順

1. **設定を残す**：管理画面の［バックアップ・復元］→［今の状態をファイルに保存］で保存し、マスターデータだけを抜き出してコミットする

   ```bash
   node scripts/master-data.mjs <保存したファイル>
   ```

   保存したファイルには参加者の名前とログイン ID が入っている。リポジトリの外に置き、不要になったら消す
2. **自動デプロイを止める**：`.github/workflows/deploy.yml` の `on:` から `push` を外して master に取り込む（外さないと、マージで再び公開される）
3. **Worker を削除する**：Cloudflare の［Workers & Pages］→ `liargame-halver` →［Settings］→［Delete］。
   Durable Object に保存したデータも消え、元には戻せない。同じアカウントの別のプロジェクトを消さないよう、名前を確かめる
4. **トークンを無効にする**：Cloudflare の［API Tokens］で、このプロジェクト用のトークンを削除する。GitHub の Secrets も消す
5. **確かめる**：公開 URL が開けないこと、［Workers & Pages］に `liargame-halver` がないことを見る
