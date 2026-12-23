// 待機画面：次のゲームが始まるまで表示する（休憩などの案内は運営が口頭で行う）
import { HgtEmblem } from "./Ornament";

export function WaitingScreen() {
  return (
    <div className="nr-waiting">
      <HgtEmblem />
      <div className="nr-await">
        <span className="nr-await-tick" aria-hidden="true" />
        <p className="nr-await-ja">ゲーム開始までお待ちください</p>
      </div>
    </div>
  );
}
