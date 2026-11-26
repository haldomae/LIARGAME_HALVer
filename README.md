# LIAR GAME（HAL Ver.）

イベント用のスマホ向けWebゲーム。Cloudflare Workers + Durable Objects + React。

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

```bash
npx wrangler login                     # 初回のみ
npm run deploy
npx wrangler secret put ADMIN_KEY      # 本番用の管理キーを設定（初回のみ。admin 以外にする）
```

管理キーを設定するまでは、本番の管理画面・投影用画面には入れません。
