# CLAUDE.md

イベント用のスマホ向けWebゲーム（LIAR GAME）。2名で Claude Code を使って開発する。
要件は `docs/requirements.md`、設計は `docs/architecture.md` を必ず参照すること。

## 現在の状態（2026-12 イベント終了・停止中）

- イベントは終了し、公開サーバーは停止する方針。**利用者の指示なしにデプロイしない**
- 復旧（再公開）・停止の手順は `docs/restore.md`。復旧を頼まれたら、まずこれを読む
- マスターデータは `restore/master-data.json`。管理画面の「ファイルから復元」で読み込む
- リポジトリは公開。参加者の名前・ログイン ID を含むバックアップ（`hgt-backup-*.json`）は絶対にコミットしない

## コマンド

- `npm run dev` … ローカル実行（http://localhost:5173 。`/admin` が管理画面、`/screen` が投影用。管理キーは `.dev.vars` の ADMIN_KEY。初回は `.dev.vars.example` をコピー）
- `npm test` … エンジンのテスト
- `npm run typecheck` … 型チェック
- `npm run loadtest -- http://localhost:5173 100 admin` … 100人同時接続のテスト（dev 起動中に別ターミナルで）
- `npm run deploy` … 手元から直接デプロイ（使わない。デプロイは GitHub Actions の手動実行で行う）
- `npm run cf-typegen` … `wrangler.jsonc` を変えたら実行（`worker-configuration.d.ts` を再生成）

作業の最後に必ず `npm run typecheck` と `npm test` を通すこと。

## 構成

- `src/shared/` … クライアントとサーバーで共有する型（コマンド、画面データ、WebSocketのメッセージ）
- `src/server/engine/` … ゲームの処理（純粋な TypeScript。Cloudflare の API を使わない）
  - `core/` … ユーザー・メダル・進行  /  `games/` … 各ゲーム（`game2.ts` が見本）
- `src/server/room.ts` … Durable Object。通信と保存だけ。ゲームの処理は書かない
- `src/client/lib/` … 接続処理（デザインを差し替えても残す）
- `src/client/pages/` … **デバッグ用の画面**。Figma のデザインで後から作り直す前提

## 守ること

- **ゲームの判定・計算はサーバー（engine）に書く。** 画面は届いたデータを描画し、コマンドを送るだけ
- **見せてはいけない情報は画面データに入れない。** 表示で隠すのではなく、views で送らない
  （例：締切前の他人の投票内容）。参加者が開発者ツールで通信を見る前提で考える
- コマンドを追加したら、権限確認（`requireAdmin` / `requirePlayer`）とテストを必ず書く
- ルール違反は `GameError` を投げる。メッセージは日本語で、そのまま利用者の画面に出る
- 管理者が操作を間違えても直せるように、管理者向けには「直接編集できる操作」を用意する
- 画面（`src/client/pages/`）の見た目は作り込まない。動きが確認できれば十分
- `RootState` の形を変えるときは、ローカルの保存データ（`.wrangler/state`）を消して確認する
- コメント・ドキュメント・エラーメッセージは日本語で書く
- 仕様が決まっていない点は推測で実装せず、`docs/requirements.md` の「未決定」に書いて相談する

## 権限

`.claude/settings.json` で、よく使うコマンド（npm・git・gh の参照系）は確認なしで実行できるようにしてある。
PR のマージは毎回確認を求め、master への直接プッシュ・強制プッシュ・手元からのデプロイは禁止している
（本番への反映は GitHub Actions の手動実行で行う）。

## Git の運用

- `master` に直接コミットしない。`feature/<内容>` ブランチを作り、Pull Request でマージする
- 1つの PR は1つの機能に絞る。PR の説明に「何を・なぜ・どう確認したか」を書く
- PR を作ったら CI（型チェック・テスト・ビルド）の結果を `gh pr checks` で確認し、失敗していれば直す
- マージの指示を受けたら `gh pr merge <番号> --squash --delete-branch` でマージする
- **自動デプロイは停止中。** master に取り込んでもデプロイされない。再公開は `docs/restore.md` の手順で行い、`gh run watch` で成否を確認して報告する
- 担当ゲームを分けて作業する（例：ゲーム1 と ゲーム3）。共通ファイルの変更は小さく、早めにマージする
