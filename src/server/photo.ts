// プロフィール画像の形式の判定（Cloudflare の API を使わないので、テストで直接動かせる）

/** 受け付ける画像の大きさの上限。管理画面で 256×256 に縮小してから送るので、通常は数十KB */
export const PHOTO_MAX_BYTES = 300 * 1024;

export type PhotoType = "image/png" | "image/jpeg" | "image/webp";

/** 保存する画像（Durable Object のストレージに、状態とは別に保存する） */
export interface PhotoBlob {
  type: PhotoType;
  data: ArrayBuffer;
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
