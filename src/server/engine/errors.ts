/** ゲームのルール上できない操作。メッセージはそのまま操作した人の画面に表示される */
export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameError";
  }
}
