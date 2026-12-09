// プロフィール画像のアップロード（管理画面）
// 選んだ画像はブラウザの中で正方形に切り抜いて 128×128 に縮小し、WebP で描き直してから送る。
// 描き直すことで、撮影場所などのメタデータ（EXIF）や、画像に紛れ込ませた余計なデータは送られない。
// 1枚 30KB（PHOTO_MAX_BYTES）に収まるまで画質を段階的に下げる。サーバーも 30KB を超える画像は受け付けない
import { PHOTO_MAX_BYTES, PHOTO_SIZE } from "../../shared/photo";

/** 縮小する前の画像の上限（大きすぎる画像はブラウザの処理が重くなるため） */
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"];
export const PHOTO_ACCEPT = ACCEPT.join(",");
/** 試す画質（高い順）。128×128 なら通常は最初の 0.8 で 10KB 前後に収まる */
const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3];

export class PhotoError extends Error {}

/** 正方形（中央）に切り抜いて 128×128 に縮小し、30KB 以下の WebP（WebP で書き出せないブラウザでは JPEG）にする */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.type === "image/svg+xml") throw new PhotoError("SVG 画像は使えません。PNG・JPEG などの写真やイラストを選んでください");
  if (file.type && !file.type.startsWith("image/")) throw new PhotoError("画像ファイルを選んでください");
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError(`画像が大きすぎます（${MAX_INPUT_BYTES / 1024 / 1024}MBまで）`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError("この画像は読み込めませんでした。PNG・JPEG・WebP の画像を選んでください");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("画像を処理できませんでした");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  bitmap.close();
  const toBlob = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // WebP で書き出せないブラウザでは PNG になるので、そのときは JPEG にする
  const first = await toBlob("image/webp", QUALITIES[0]!);
  const type = first?.type === "image/webp" ? "image/webp" : "image/jpeg";
  for (const quality of QUALITIES) {
    const blob = quality === QUALITIES[0] && type === "image/webp" ? first : await toBlob(type, quality);
    if (!blob) break;
    if (blob.size <= PHOTO_MAX_BYTES) return blob;
  }
  throw new PhotoError(`画像を ${PHOTO_MAX_BYTES / 1024}KB 以下に圧縮できませんでした。別の画像を選んでください`);
}

async function request(method: "POST" | "DELETE", adminKey: string, userId: string, body?: Blob): Promise<void> {
  const res = await fetch(`/api/avatar?userId=${encodeURIComponent(userId)}`, {
    method,
    headers: { "X-Admin-Key": adminKey, ...(body ? { "Content-Type": body.type } : {}) },
    body,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new PhotoError(data?.error ?? `画像を保存できませんでした（${res.status}）`);
  }
}

export async function uploadPhoto(adminKey: string, userId: string, file: File): Promise<void> {
  await request("POST", adminKey, userId, await preparePhoto(file));
}

export async function deletePhoto(adminKey: string, userId: string): Promise<void> {
  await request("DELETE", adminKey, userId);
}
