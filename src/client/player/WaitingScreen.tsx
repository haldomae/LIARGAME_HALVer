// 待機画面：次のゲームが始まるまで表示する。運営の案内（休憩・移動など）があれば大きく出す
import type { NoticeView } from "../../shared/views";
import { HgtEmblem } from "./Ornament";

const KIND_LABEL = { waiting: "待機", break: "休憩", move: "移動" } as const;

export function WaitingScreen({ notice }: { notice: NoticeView | null }) {
  return (
    <div className="nr-waiting">
      <HgtEmblem />
      {notice ? (
        <div className="nr-notice-board">
          <span className="nr-label">{KIND_LABEL[notice.kind]}のご案内</span>
          <p className="nr-notice-title">{notice.title}</p>
          {notice.body && <p className="nr-notice-body">{notice.body}</p>}
          {(notice.next || notice.startAt) && (
            <p className="nr-notice-next">
              {notice.next && <>次は <b>{notice.next}</b></>}
              {notice.startAt && <>（{notice.startAt} 開始予定）</>}
            </p>
          )}
        </div>
      ) : (
        <div className="nr-await">
          <span className="nr-await-tick" aria-hidden="true" />
          <p className="nr-await-ja">ゲーム開始までお待ちください</p>
        </div>
      )}
    </div>
  );
}
