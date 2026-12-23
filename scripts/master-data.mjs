// マスターデータの抜き出し
// 管理画面の「バックアップ・復元」で保存したファイルから、設定（マスターデータ）だけを抜き出す。
// 使い方: node scripts/master-data.mjs <バックアップのファイル> [出力先（省略時 restore/master-data.json）]
//
// リポジトリは公開されているので、残してよい項目だけを1つずつ選んで書き出す（知らない項目は書き出さない）。
// 参加者（名前・ログイン ID）・メダルの保有と取引・投票や対戦の記録・順位・操作ログは含めない。
// 出力は同じ「hgt-backup」形式なので、管理画面の「ファイルから復元」でそのまま読み込める
// （足りない項目は、読み込むときに normalizeState が初期値で補う）。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCREENS = ["waiting", "game1", "game2", "game3", "final"];

/** o から keys の項目だけを取り出す（ない項目は入れない） */
function pick(o, keys) {
  return Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
}

/** バックアップ（hgt-backup 形式）から、マスターデータだけのバックアップを作る */
export function extractMaster(backup) {
  if (backup?.format !== "hgt-backup" || !backup.state) throw new Error("このシステムのバックアップファイルではありません");
  const s = backup.state;
  return {
    format: "hgt-backup",
    version: 1,
    exportedAt: backup.exportedAt,
    state: {
      schemaVersion: s.schemaVersion,
      users: {},
      userOrder: [],
      medals: pick(s.medals, ["initialCount"]),
      scoring: {
        ...pick(s.scoring, ["mode", "pointsPerMedal"]),
        ...(s.scoring?.grades ? { grades: s.scoring.grades } : {}),
        ...(s.scoring?.bonus ? { bonus: s.scoring.bonus } : {}),
      },
      display: pick(s.display, ["money"]),
      rules: Object.fromEntries(SCREENS.filter((id) => s.rules?.[id]).map((id) => [id, pick(s.rules[id], ["title", "body"])])),
      game1: pick(s.game1, ["winnersPerRoom", "unusedMode", "tieMode", "runoffBallots", "totalTurns", "roomNames"]),
      game2: {
        ...pick(s.game2, ["totalTurns", "teamSize"]),
        settings: pick(s.game2?.settings, ["initialCash", "maxSmuggle", "penaltyRate", "penaltyTo"]),
      },
      game3: pick(s.game3, ["maxRevotes"]),
    },
    logs: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output = "restore/master-data.json"] = process.argv.slice(2);
  if (!input) {
    console.error("使い方: node scripts/master-data.mjs <バックアップのファイル> [出力先]");
    process.exit(1);
  }
  const master = extractMaster(JSON.parse(readFileSync(input, "utf8")));
  mkdirSync(dirname(resolve(output)), { recursive: true });
  writeFileSync(output, `${JSON.stringify(master, null, 2)}\n`);
  console.log(`マスターデータを ${output} に書き出しました（参加者・履歴は含みません）`);
}
