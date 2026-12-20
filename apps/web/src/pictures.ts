import { openDatabase } from "./keep.ts";
import { stored } from "./channel.ts";

// The pictures of the codes checked (backlog 8.12 a; ADR 0007 decision 16, amended): kept only when the person says
// so (the owner, 18 December 2026: a setting decides; off by default, as a picture may show more than the code), on
// this device, in the application's IndexedDB database (version 3 adds the store pictures, keyed by the reading's id),
// reduced so that a thousand of them stay near 100 MB, and deleted with their reading. The pictures of the item a
// person adds by hand to a reading (8.12 b) are kept the same way, each under the key [the reading's id, its number].

/** The longest side a picture is kept at, in pixels: a code's modules still show, a label's text may not. */
export const PICTURE_SIDE = 1024;
/** JPEG quality of a picture kept: about 60 to 150 KB at 1024 px. */
export const PICTURE_QUALITY = 0.7;
const PICTURES = "pictures";

/** The size a picture is kept at: its own when small enough, else its longest side PICTURE_SIDE, the shape kept. */
export function keptSize(width: number, height: number, side = PICTURE_SIDE): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The picture as it is kept: drawn at once at its kept size (so a camera's canvas can draw the next frame) and made a
 * JPEG. Null when the browser cannot make one.
 */
export function shrink(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const size = keptSize(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.drawImage(source, 0, 0, size.width, size.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", PICTURE_QUALITY));
}

/** A picture file as it is kept; an SVG, which createImageBitmap does not take, through an image element. */
export async function shrinkFile(file: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      return await shrink(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return await shrink(image, image.naturalWidth || 1024, image.naturalHeight || 1024);
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(PICTURES, mode);
    const request = act(transaction.objectStore(PICTURES));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return request ? request.result : undefined;
  } finally {
    db.close();
  }
}

/**
 * Where a picture is kept: the picture a reading was read in under its id; a picture of the item added by hand to it
 * (8.12 b) under [its id, its number], so that every picture of a reading lies between [id] and [id, Infinity].
 */
export function pictureKey(id: number, added?: number): number | number[] {
  return added === undefined ? id : [id, added];
}

/** The number of the next picture added to a reading: one past the highest, so a number deleted is never reused. */
export function nextAdded(added: readonly number[] | undefined): number {
  return Math.max(0, ...(added ?? [])) + 1;
}

/** Keeps the picture of the reading kept under this id (or a picture added to it); false when the browser keeps nothing. */
export async function savePicture(id: number, picture: Blob, added?: number): Promise<boolean> {
  try {
    await run("readwrite", (s) => s.put(picture, pictureKey(id, added)));
    return true;
  } catch {
    return false;
  }
}

/** The picture of the reading kept under this id (or the picture added to it under this number), if one was kept. */
export async function loadPicture(id: number, added?: number): Promise<Blob | null> {
  try {
    return ((await run("readonly", (s) => s.get(pictureKey(id, added)))) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Deletes one picture added to a reading by hand (8.12 b). */
export async function deleteAdded(id: number, added: number): Promise<boolean> {
  try {
    await run("readwrite", (s) => s.delete(pictureKey(id, added)));
    return true;
  } catch {
    return false;
  }
}

/** Deletes the pictures of these readings, those added by hand with them; with no ids, every picture. */
export async function deletePictures(ids?: readonly number[]): Promise<boolean> {
  try {
    await run("readwrite", (s) => {
      if (!ids) return s.clear();
      for (const id of ids) {
        s.delete(id);
        s.delete(IDBKeyRange.bound([id], [id, Infinity]));
      }
    });
    return true;
  } catch {
    return false;
  }
}

/** Keep pictures, remembered by this browser; off unless the person turns it on. */
const KEEP = stored("gs1-label-studio.keep-pictures");
export function keepPictures(): boolean {
  try {
    return localStorage.getItem(KEEP) === "1";
  } catch {
    return false;
  }
}
export function setKeepPictures(on: boolean) {
  try {
    if (on) localStorage.setItem(KEEP, "1");
    else localStorage.removeItem(KEEP);
  } catch {
    // not remembered: it lasts for the visit
  }
}
