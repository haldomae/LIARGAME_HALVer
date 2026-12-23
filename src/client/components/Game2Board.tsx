// 密輸ゲームの金額表示（投影用画面で盛り上げるための演出つき）
// 表示するデータはサーバーから届いたものだけ。ここでは見せ方だけを決める
import { useEffect, useRef, useState } from "react";
import type { Game2GroupNo, Game2GroupView, Game2SmuggleEvent } from "../../shared/games/game2";
import { GAME2_TEAM_NAMES, northFirst } from "../../shared/games/game2";
import { formatYen } from "../../shared/money";

/** 値が変わったら、前の値から新しい値まで数字を動かす */
export function useCountUp(value: number, ms = 900): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const begin = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(begin + (value - begin) * eased);
      setShown(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/** 金額1つ。増減したら一瞬だけ差分を表示する */
function Amount({ label, value }: { label: string; value: number }) {
  const shown = useCountUp(value);
  const prev = useRef(value);
  const [delta, setDelta] = useState<{ n: number; key: number } | null>(null);
  useEffect(() => {
    if (value !== prev.current) {
      setDelta({ n: value - prev.current, key: Date.now() });
      prev.current = value;
      const t = setTimeout(() => setDelta(null), 2500);
      return () => clearTimeout(t);
    }
  }, [value]);
  return (
    <div className="g2-amount">
      <div className="g2-label">{label}</div>
      <div className={`g2-value ${delta ? (delta.n > 0 ? "up" : "down") : ""}`} key={delta?.key}>
        {/* 数字が動いている間は100万円単位に丸めて、表示がちらつかないようにする */}
        {formatYen(shown === value ? value : Math.round(shown / 1_000_000) * 1_000_000)}
      </div>
      {delta && (
        <div className={`g2-delta ${delta.n > 0 ? "up" : "down"}`} key={`d${delta.key}`}>
          {delta.n > 0 ? "+" : ""}
          {formatYen(delta.n)}
        </div>
      )}
    </div>
  );
}

/** 密輸成功・検査成功の大きな告知。画面を開いた後に記録されたものだけを数秒間出す */
function SmuggleBanner({ event }: { event: Game2SmuggleEvent | null }) {
  const firstNo = useRef(event?.no ?? 0);
  const [visible, setVisible] = useState<Game2SmuggleEvent | null>(null);
  useEffect(() => {
    if (!event || event.no <= firstNo.current) return;
    setVisible(event);
    const t = setTimeout(() => setVisible(null), 6000);
    return () => clearTimeout(t);
  }, [event?.no]);
  if (!visible) return null;
  // 検査したのは、密輸した側の相手グループ
  const inspector = GAME2_TEAM_NAMES[visible.group === 0 ? 1 : 0];
  if (visible.kind === "caught") {
    return (
      <div className="g2-banner is-caught" key={visible.no}>
        <span className="g2-banner-label">検査成功</span>
        <span className="g2-banner-group">{inspector}が密輸を見破り没収</span>
        <span className="g2-banner-amount">{formatYen(visible.amount)}</span>
      </div>
    );
  }
  if (visible.kind === "falseDoubt") {
    return (
      <div className="g2-banner is-caught" key={visible.no}>
        <span className="g2-banner-label">ダウト失敗</span>
        <span className="g2-banner-group">トランクは空。{inspector}が支払い</span>
        <span className="g2-banner-amount">{formatYen(visible.amount)}</span>
      </div>
    );
  }
  return (
    <div className="g2-banner" key={visible.no}>
      <span className="g2-banner-label">密輸成功</span>
      <span className="g2-banner-group">
        {visible.groupName}
        {!!visible.penalty && `（ダウトが外れて ${inspector}が ${formatYen(visible.penalty)} 支払い）`}
      </span>
      <span className="g2-banner-amount">{formatYen(visible.amount)}</span>
    </div>
  );
}

export function Game2Board(props: {
  groups: Game2GroupView[];
  winner: Game2GroupNo | null;
  lastSmuggle: Game2SmuggleEvent | null;
  myGroup?: Game2GroupNo | null;
}) {
  const { groups, winner, lastSmuggle, myGroup } = props;
  // 北の国を左に出す
  const ordered = northFirst(groups);
  const sum = ordered.reduce((a, g) => a + g.cash + g.smuggled, 0);
  return (
    <div className="g2-board">
      <SmuggleBanner event={lastSmuggle} />
      <div className="g2-groups">
        {ordered.map((g) => (
          <div
            key={g.no}
            className={`g2-group g2-group-${g.no} ${winner === g.no ? "win" : ""} ${winner !== null && winner !== g.no ? "lose" : ""} ${myGroup === g.no ? "mine" : ""}`}
          >
            <div className="g2-name">
              {g.name}
              {winner === g.no && <span className="g2-win">勝利</span>}
              {myGroup === g.no && <span className="g2-mine">あなたの国</span>}
              {/* 相手の国にも同じ高さの空きを取り、両方の国の項目の高さをそろえる */}
              {myGroup != null && myGroup !== g.no && <span className="g2-mine is-spacer" aria-hidden="true">あなたの国</span>}
            </div>
            <Amount label="所持金" value={g.cash} />
            <Amount label="密輸済み資金" value={g.smuggled} />
            <div className="g2-total">
              <span className="g2-label">合計（最終資金）</span>
              <span className="g2-total-value">{formatYen(g.cash + g.smuggled)}</span>
            </div>
            <div className="g2-members">{g.members.length} 人</div>
          </div>
        ))}
      </div>
      {/* 所持金＋密輸済み資金の合計（最終資金）の比較バー */}
      <div className="g2-bar" title="所持金＋密輸済み資金の合計の比較">
        {ordered.map((g) => (
          <div key={g.no} className={`g2-bar-${g.no}`} style={{ flexGrow: sum > 0 ? (g.cash + g.smuggled) : 1 }}>
            {g.name} {formatYen((g.cash + g.smuggled))}
          </div>
        ))}
      </div>
    </div>
  );
}
