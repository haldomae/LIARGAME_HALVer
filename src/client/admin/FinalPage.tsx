// 最終結果：少数決の終了 → 約束済みの取引の履行 → 取引の締切 → 最終集計 → 結果公開、の順に進める
// 総合ランキングは有効メダルを1枚以上持つ全員（敗退者も含む）。表彰は総合1位のみ（同率1位は全員）
import type { FinalStanding } from "../../shared/final";
import { ArmCommand, Badge, Card, Fold, useAdmin, useNameOf } from "./ui";

export function FinalPage() {
  const { view, go } = useAdmin();
  const f = view.final;
  const g3 = view.game3;
  const nameOf = useNameOf();
  const closed = view.medals.tradingClosed;
  const steps = [
    { label: "少数決の終了・最終勝者の確定", done: g3.phase === "finished" && g3.settled },
    { label: "約束済みの取引を履行（メダル取引）", done: closed },
    { label: "メダル取引の締切", done: closed },
    { label: "最終集計（順位を固定）", done: !!f.frozen },
    { label: "結果公開", done: f.published },
  ];
  const rows = f.frozen ?? f.preview;
  return (
    <div className="page">
      <Card tone="focus" title="最終結果の進行">
        <ol className="steps steps-vertical">
          {steps.map((s, i) => (
            <li key={i} className={s.done ? "is-done" : steps.findIndex((x) => !x.done) === i ? "is-current" : ""}>
              {s.label}
            </li>
          ))}
        </ol>
        <p>
          少数決の最終勝者：<b>{g3.settled ? g3.survivors.map(nameOf).join("、") || "なし" : "未確定"}</b>
          <span className="muted">（総合ランキングの1位とは別です）</span>
        </p>
        <div className="primary-action stack">
          {!closed && (
            <div className="row">
              <span className="muted">約束済みの取引を「メダル取引」で反映してから締め切ってください。</span>
              <button type="button" className="btn btn-default" onClick={() => go("trade")}>
                メダル取引を開く
              </button>
              <ArmCommand variant="primary" confirm="メダル取引を締め切ります。以降の取引は例外としてだけ反映できます" confirmLabel="締め切る" command={{ type: "medal/setTradingClosed", closed: true }}>
                メダル取引を締め切る
              </ArmCommand>
            </div>
          )}
          {closed && !f.frozen && (
            <div className="row">
              <ArmCommand variant="danger" size="sm" confirm="締切を取り消して、取引を再開します" confirmLabel="再開する" command={{ type: "medal/setTradingClosed", closed: false }}>
                締切を取り消す
              </ArmCommand>
            </div>
          )}
          {!f.frozen ? (
            <ArmCommand
              variant="primary"
              size="lg"
              reason={f.freezeBlockedReason}
              confirm={<>今のメダルで総合ランキング（{f.preview.length} 人）を固定します。この後のメダルの移動は順位に反映されません</>}
              confirmLabel="集計して固定"
              command={{ type: "final/freeze" }}
            >
              最終集計（順位を固定）
            </ArmCommand>
          ) : (
            <div className="row">
              {!f.published ? (
                <ArmCommand variant="primary" size="lg" confirm={<>総合ランキング（{f.frozen.length} 人・1位 {f.champions.map((c) => c.name).join("、")}）を全員の画面に公開します</>} confirmLabel="公開する" command={{ type: "final/publish" }} doneText="公開しました">
                  結果を公開する
                </ArmCommand>
              ) : (
                <ArmCommand confirm="公開を取り消します（参加者・中継画面は発表前に戻ります）" confirmLabel="公開を取り消す" command={{ type: "final/unpublish" }}>
                  公開を取り消す
                </ArmCommand>
              )}
              <ArmCommand variant="danger" size="sm" confirm="最終集計を取り消します（公開も取り消し、修正の後に集計し直します）" confirmLabel="集計を取り消す" command={{ type: "final/unfreeze" }}>
                集計を取り消す（再集計）
              </ArmCommand>
            </div>
          )}
        </div>
      </Card>

      <Card
        title={
          <>
            総合ランキング　{f.frozen ? <Badge tone="ok">固定済み {new Date(f.frozenAt ?? 0).toLocaleTimeString()}</Badge> : <Badge tone="warn">未集計（今のメダルでの目安）</Badge>} {f.published && <Badge tone="navy">公開中</Badge>}
          </>
        }
      >
        {f.frozen && f.champions.length > 0 && (
          <p className="champion-line">
            CHAMPION（総合1位）：<b>{f.champions.map((c) => c.name).join("、")}</b>
            {f.champions.length > 1 && <Badge tone="warn">同率1位 {f.champions.length} 人（表彰の方法は運営が判断）</Badge>}
          </p>
        )}
        <Standings rows={rows} unit={f.scoring === "points" ? "点" : "ポイント"} />
      </Card>
      <Fold id="final-ranking" title="途中経過のポイントランキング（中継画面の待機画面に出す）" hint={view.medals.published ? `公開中（${new Date(view.medals.published.at).toLocaleTimeString()} 時点）` : "非公開"}>
        <p className="muted small">リアルタイムでは出しません。公開した時点の順位だけを中継画面に出します。</p>
        <div className="row">
          <ArmCommand confirm="今の順位を中継画面（待機画面）に公開します" confirmLabel="公開する" command={{ type: "medal/publishRanking" }}>
            今の順位を公開
          </ArmCommand>
          <ArmCommand disabled={!view.medals.published} confirm="公開中のランキングを非公開にします" confirmLabel="非公開にする" command={{ type: "medal/unpublishRanking" }}>
            非公開にする
          </ArmCommand>
        </div>
      </Fold>
    </div>
  );
}

function Standings({ rows, unit }: { rows: FinalStanding[]; unit: string }) {
  if (rows.length === 0) return <p className="muted">有効メダルを持っている人がいません</p>;
  return (
    <div className="table-wrap">
      <table className="tbl tbl-compact">
        <thead>
          <tr>
            <th className="num">順位</th>
            <th>名前</th>
            <th className="num">有効メダル</th>
            <th className="num">{unit}</th>
            <th>状態</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.rank === 1 ? "is-lead" : ""}>
              <td className="num">{r.rank}位</td>
              <td>
                <b>{r.name}</b>
              </td>
              <td className="num">{r.validCount} 枚</td>
              <td className="num">{r.score.toLocaleString("ja-JP")}</td>
              <td>{r.active ? <Badge tone="ok">勝ち残り</Badge> : <Badge tone="muted">敗退</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
