// バックアップ・復元・リセット
// 復元・リセットのような重大な操作は、これまでどおり確認ダイアログ（リセットは2回）で確かめる
import { useRef, useState } from "react";
import type { ResetCommand } from "../../shared/commands";
import { downloadBackup, restoreBackup } from "../lib/backup";
import { Card, useAdmin } from "./ui";

const RESETS: { command: ResetCommand; label: string; detail: string; danger?: boolean }[] = [
  { command: { type: "reset/game", game: "game1" }, label: "英雄ゲームをリセット", detail: "チーム・票数・得票・勝者などを初期状態に戻します。敗退・勝ち残りの状態は変わりません。" },
  { command: { type: "reset/game", game: "game2" }, label: "密輸ゲームをリセット", detail: "国の振り分け・金額・勝利した国などを初期状態に戻します。敗退・勝ち残りの状態は変わりません。" },
  { command: { type: "reset/game", game: "game3" }, label: "少数決をリセット", detail: "オーナー・質問・投票・結果・勝ち残りなどを初期状態に戻します。敗退・勝ち残りの状態は変わりません。" },
  { command: { type: "reset/logs" }, label: "操作履歴をリセット", detail: "操作履歴をすべて消します。" },
  { command: { type: "reset/users" }, label: "参加者の登録をリセット", detail: "全参加者（ログインに使う ID を含む）を削除し、メダル・全ゲーム・最終結果のデータも消します。ログイン中の参加者は切断されます。", danger: true },
  { command: { type: "reset/all" }, label: "すべてをリセット", detail: "参加者・メダル・全ゲーム・最終結果・設定・操作履歴をすべて消し、最初の状態に戻します。", danger: true },
];

export function BackupPage() {
  const { adminKey, operator, send } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await task() });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "失敗しました" });
    } finally {
      setBusy(false);
    }
  };
  const reset = async (r: (typeof RESETS)[number]) => {
    if (!confirm(`【${r.label}】\n${r.detail}\n\nデータは保存先から完全に削除され、「取り消す」でも元に戻せません。実行しますか？`)) return;
    if (r.danger && !confirm(`本当に「${r.label}」を実行しますか？この操作は元に戻せません。`)) return;
    const err = await send(r.command, { quiet: true });
    setMessage(err ? { ok: false, text: err } : { ok: true, text: `${r.label}を実行しました` });
  };
  return (
    <div className="page">
      <Card title="バックアップ">
        <p className="muted small">各ゲームの終了時など、区切りごとに保存してください。ファイルには参加者のログインに使う ID も含まれるため、取り扱いに注意してください。</p>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(() => downloadBackup(adminKey))}>
            今の状態をファイルに保存
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (!confirm(`「${f.name}」の内容で、全員の状態（参加者・メダル・全ゲーム）を置き換えます。\n\n今の状態は「取り消す」で戻せます。復元しますか？`)) return;
              void run(() => restoreBackup(adminKey, operator, f));
            }}
          />
          <button type="button" className="btn btn-default" disabled={busy} onClick={() => file.current?.click()}>
            ファイルから復元
          </button>
        </div>
        {message && <p className={message.ok ? "ok-text" : "danger-text"}>{message.text}</p>}
      </Card>
      <Card title="メダル" tone="warn">
        <div className="row">
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              if (!confirm("全員のメダルを「自分名義 × 初期枚数」の状態に戻します。実行しますか？")) return;
              const err = await send({ type: "medal/resetAll" }, { quiet: true });
              setMessage(err ? { ok: false, text: err } : { ok: true, text: "全員のメダルを初期状態に戻しました" });
            }}
          >
            全員のメダルを初期状態に戻す
          </button>
        </div>
      </Card>
      <Card title="リセット（データは完全に削除され、取り消しできません）" tone="danger">
        <table className="tbl tbl-compact">
          <tbody>
            {RESETS.map((r) => (
              <tr key={r.label}>
                <td className="nowrap">
                  <button type="button" className={`btn ${r.danger ? "btn-danger" : "btn-default"}`} onClick={() => void reset(r)}>
                    {r.label}
                  </button>
                </td>
                <td className="muted">{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
