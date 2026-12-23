// イベント設定：メダル・ポイント・金額の表示・ルールの文章
// グレードの倍率・交換ボーナス・シークレットミッションは本番では使わないため出さない（保存データはそのまま）
import { useState } from "react";
import type { Command } from "../../shared/commands";
import { MONEY_UNIT_MAX, formatYen } from "../../shared/money";
import type { ScreenId } from "../../shared/types";
import { SCREEN_LABELS } from "./AdminApp";
import { ArmButton, ArmCommand, Badge, Card, ChangeList, CommandButton, Field, Fold, sendAll, useAdmin } from "./ui";

export function SettingsPage() {
  return (
    <div className="page">
      <MedalSettings />
      <MoneySettings />
      <Fold id="settings-rules" title="ルールの文章（参加者の「ルール確認」）">
        <RulesEditor />
      </Fold>
    </div>
  );
}

function MedalSettings() {
  const { view, send } = useAdmin();
  const sc = view.scoring;
  const [initial, setInitial] = useState(String(view.medals.initialCount));
  const [per, setPer] = useState(String(sc.pointsPerMedal));
  const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : null);
  const changes: { label: string; from: string; to: string; cmd: Command }[] = [];
  if (num(initial) !== null && num(initial) !== view.medals.initialCount) changes.push({ label: "初期メダル（自分名義）", from: `${view.medals.initialCount}枚`, to: `${initial}枚`, cmd: { type: "medal/setInitialCount", count: num(initial)! } });
  if (num(per) !== null && (num(per) !== sc.pointsPerMedal || sc.mode !== "count"))
    changes.push({ label: "有効メダル1枚", from: sc.mode === "count" ? `${sc.pointsPerMedal}ポイント` : "ポイント制（グレード）", to: `${per}ポイント`, cmd: { type: "scoring/set", settings: { mode: "count", pointsPerMedal: num(per)!, grades: sc.grades, bonus: sc.bonus } } });
  return (
    <Card title={<>メダル・ポイント {sc.locked && <Badge tone="ok">本番用に固定中</Badge>}</>}>
      {sc.mode !== "count" && <p className="note note-warn">得点がポイント制（グレード）になっています。本番は「有効メダル1枚＝100ポイント」です。下で反映すると切り替わります。</p>}
      <div className="form-grid">
        <Field label="初期メダル（1人・自分名義）" hint="基本 100 枚。これから登録する人に適用">
          <input className="input input-num" inputMode="numeric" value={initial} onChange={(e) => setInitial(e.target.value)} />
        </Field>
        <Field label="有効メダル1枚のポイント" hint="基本 100。敗退者名義のメダルは0ポイント">
          <input className="input input-num" inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} disabled={sc.locked} />
        </Field>
      </div>
      <ChangeList items={changes} />
      <div className="row">
        <ArmButton variant="primary" disabled={changes.length === 0} confirm={<>{changes.length} 件の設定を反映します</>} confirmLabel="設定を反映する" run={() => sendAll(send, changes.map((c) => c.cmd))}>
          設定を反映する
        </ArmButton>
        <ArmCommand
          confirm={sc.locked ? "得点のルールの固定を解除します" : "今の得点のルールを本番用に固定します（固定中は変更できません）"}
          confirmLabel={sc.locked ? "固定を解除" : "固定する"}
          command={{ type: "scoring/lock", locked: !sc.locked }}
        >
          {sc.locked ? "固定を解除" : "本番用に固定"}
        </ArmCommand>
      </div>
    </Card>
  );
}

function MoneySettings() {
  const { view } = useAdmin();
  const cur = view.display.money;
  const preset = cur.unit === "円" ? "yen" : cur.unit === "" ? "none" : "custom";
  const [kind, setKind] = useState<"yen" | "custom" | "none">(preset);
  const [custom, setCustom] = useState(preset === "custom" ? cur.unit : "");
  const [style, setStyle] = useState(cur.style);
  const unit = kind === "yen" ? "円" : kind === "none" ? "" : custom.trim();
  const sample = { unit, style };
  const changed = unit !== cur.unit || style !== cur.style;
  return (
    <Card title="金額の表示（密輸ゲーム）">
      <p className="muted small">参加者・中継・管理画面の表示だけが変わります。保存している金額と計算は変わりません。</p>
      <div className="form-grid">
        <Field label="単位">
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="none">単位なし（108億5,000万）</option>
            <option value="yen">円</option>
            <option value="custom">任意の単位</option>
          </select>
        </Field>
        {kind === "custom" && (
          <Field label={`任意の単位（${MONEY_UNIT_MAX}文字まで）`}>
            <input className="input" value={custom} maxLength={MONEY_UNIT_MAX} onChange={(e) => setCustom(e.target.value)} placeholder="例：G" />
          </Field>
        )}
        <Field label="区切り方">
          <select className="select" value={style} onChange={(e) => setStyle(e.target.value as typeof style)}>
            <option value="oku">億・万（108億5,000万）</option>
            <option value="comma">3桁区切り（10,850,000,000）</option>
          </select>
        </Field>
      </div>
      <p>
        表示の例：<b className="money">{formatYen(10_850_000_000, sample)}</b>　（今：<span className="money">{formatYen(10_850_000_000, cur)}</span>）
      </p>
      <CommandButton variant="primary" disabled={!changed || (kind === "custom" && !unit)} command={{ type: "display/setMoney", format: sample }}>
        この表示にする
      </CommandButton>
    </Card>
  );
}

function RulesEditor() {
  const { view } = useAdmin();
  return (
    <div className="stack">
      {(Object.keys(SCREEN_LABELS) as ScreenId[]).map((s) => (
        <RuleItem key={`${s}:${view.rules[s].title}:${view.rules[s].body}`} screen={s} />
      ))}
    </div>
  );
}

function RuleItem({ screen }: { screen: ScreenId }) {
  const { view } = useAdmin();
  const rule = view.rules[screen];
  const [title, setTitle] = useState(rule.title);
  const [body, setBody] = useState(rule.body);
  const dirty = title !== rule.title || body !== rule.body;
  return (
    <div className="rule-item">
      <div className="row">
        <b>{SCREEN_LABELS[screen]}</b> {rule.edited ? <Badge tone="info">変更済み</Badge> : <Badge tone="muted">初期値</Badge>}
      </div>
      <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="見出し" />
      <textarea className="input textarea" rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="本文" />
      <div className="row">
        <CommandButton variant="primary" disabled={!dirty} command={() => ({ type: "rules/set", screen, title, body })}>
          保存
        </CommandButton>
        <button type="button" className="btn btn-ghost" disabled={!dirty} onClick={() => (setTitle(rule.title), setBody(rule.body))}>
          編集を取り消す
        </button>
        <ArmCommand size="sm" disabled={!rule.edited} confirm="初期値の文章に戻します" confirmLabel="戻す" command={{ type: "rules/reset", screen }}>
          初期値に戻す
        </ArmCommand>
      </div>
    </div>
  );
}
