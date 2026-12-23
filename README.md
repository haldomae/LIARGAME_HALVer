# LIAR GAME（HAL Ver.）

イベント用のスマホ向けWebゲーム。Cloudflare Workers + Durable Objects + React。

> **イベントは終了し、公開サーバーは停止しています。** もう一度公開する手順は [docs/restore.md](docs/restore.md) を参照。

- 要件：[docs/requirements.md](docs/requirements.md)
- 設計：[docs/architecture.md](docs/architecture.md)
- Claude Code 向けのルール：[CLAUDE.md](CLAUDE.md)

## はじめかた

必要なもの：Node.js 20 以上（22 以上を推奨）、Git

```bash
npm install
cp .dev.vars.example .dev.vars    # Windows（コマンドプロンプト）は copy .dev.vars.example .dev.vars
npm run dev
```

| URL | 画面 |
|---|---|
| http://localhost:5173/ | プレイヤー画面 |
| http://localhost:5173/admin | 管理画面（管理キー：`admin`） |
| http://localhost:5173/screen | 投影用画面（管理キー：`admin`） |

動作確認の手順：

1. 管理画面でユーザーを作成する（例：`user01,山田`）
2. 別のブラウザ（またはシークレットウィンドウ）でプレイヤー画面を開き、`user01` でログインする
3. 管理画面で画面を切り替えると、プレイヤー画面が自動で切り替わる

スマホで確認するときは、PCと同じWi-Fiにつないで `npm run dev -- --host` で起動し、表示されたアドレスを開く。

## テスト

```bash
npm test            # エンジンのテスト
npm run typecheck   # 型チェック
# 100人同時接続のテスト（npm run dev を起動したまま、別のターミナルで）
npm run loadtest -- http://localhost:5173 100 admin
```

## デプロイ（Cloudflare）

**自動デプロイは停止中です。** デプロイは GitHub Actions の［Deploy］を手動で実行します（`.github/workflows/deploy.yml`）。復旧の手順は [docs/restore.md](docs/restore.md) を参照。
Pull Request を作ると、型チェック・テスト・ビルドが自動で走ります（`.github/workflows/ci.yml`）。

### 初回だけ必要な設定

1. Cloudflare のダッシュボードで、Workers の `workers.dev` サブドメインを登録する（未登録の場合）
2. Cloudflare の［My Profile］→［API Tokens］で、テンプレート「Edit Cloudflare Workers」からトークンを作る
3. GitHub のリポジトリの［Settings］→［Secrets and variables］→［Actions］に次を登録する

| 名前 | 値 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | 2 で作ったトークン |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare のアカウントID（ダッシュボードの右側などに表示） |
| `ADMIN_KEY` | 本番の管理画面に入るためのキー（`admin` 以外にする） |

登録していない場合、デプロイは警告を出してスキップされます。
登録後に GitHub の［Actions］→［Deploy］→［Run workflow］（または `gh workflow run deploy.yml`）で手動実行できます。

デプロイ先の URL は `https://liargame-halver.<サブドメイン>.workers.dev` です。

### 手元から直接デプロイする場合

```bash
npx wrangler login
npm run deploy
```
