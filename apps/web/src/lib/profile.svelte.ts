import { MAX_PICTURE_LENGTH } from "@game/protocol";

/**
 * The player's profile picture, kept in this browser. It is shrunk to a small
 * square so it fits the match server's limit when sent with an online join.
 */
const KEY = "game:picture:v1";
/** Pixels on each side of the stored picture. */
const SIZE = 96;

function load(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export const profile = $state({ picture: load() });

export function clearPicture(): void {
  profile.picture = "";
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage blocked.
  }
}

/**
 * Crops an image file to a centered square, shrinks it, and stores it.
 * Returns false when the file isn't a readable image or can't be made small enough.
 */
export async function setPictureFromFile(file: File): Promise<boolean> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return false;
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  // Lower the quality until the picture fits the server's limit.
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const url = canvas.toDataURL("image/webp", quality);
    const usable = url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/jpeg", quality);
    if (usable.length <= MAX_PICTURE_LENGTH) {
      profile.picture = usable;
      try {
        localStorage.setItem(KEY, usable);
      } catch {
        // Storage full: the picture lasts until the page closes.
      }
      return true;
    }
  }
  return false;
}
