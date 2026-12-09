// プロフィール画像の形式の判定と、使われている画像の判定（Cloudflare の API を使わないので、テストで直接動かせる）
import { PHOTO_MAX_BYTES } from "../shared/photo";
import type { RootState } from "./engine/state";

/**
 * 受け付ける画像の大きさの上限（30KB）。管理画面で 128×128 の WebP に縮小・圧縮してから送る。
 * 上限を下げる前に保存した画像（256×256・300KBまで）は、そのまま表示できる（取得時には大きさを確かめない）
 */
export { PHOTO_MAX_BYTES };

export type PhotoType = "image/png" | "image/jpeg" | "image/webp";

/** 保存する画像（Durable Object のストレージに、状態とは別に保存する） */
export interface PhotoBlob {
  type: PhotoType;
  data: ArrayBuffer;
}

/**
 * 使われている画像の番号。今の状態と、取り消し用の履歴（まだ取り消しで戻せる状態）のどれかで使われていれば「使用中」
 * 使用中でない画像は、取り消しても戻らないので削除してよい
 */
export function photoIdsInUse(states: readonly RootState[]): Set<string> {
  const ids = new Set<string>();
  for (const state of states) {
    for (const user of Object.values(state.users)) if (user.avatar?.photo) ids.add(user.avatar.photo);
  }
  return ids;
}

/** 保存されている画像のうち、使用中でないもの（削除してよいもの） */
export function unusedPhotoIds(stored: Iterable<string>, states: readonly RootState[]): string[] {
  const inUse = photoIdsInUse(states);
  return [...stored].filter((id) => !inUse.has(id));
}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

/** ファイルの先頭（マジックナンバー）から形式を判定する。PNG・JPEG・WebP 以外は null */
export function sniffImageType(b: Uint8Array): PhotoType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // RIFF....WEBP
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/**
 * 本文を最大 max バイトまで読む。超えたら読むのをやめて null を返す
 * （Content-Length の申告がない・偽っている送り方でも、大きなデータをメモリに読み込まない）
 */
export async function readAtMost(request: Request, max: number): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}
