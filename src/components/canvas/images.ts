import { useEffect, useState } from 'react';
import type { CanvasElement, ImageElement, Point } from 'kaori-core';
import { createImage, hashBytes } from 'kaori-core';
import type { ElementStyle } from 'kaori-core';
import { sqliteCanvasFileStore } from '../../storage/sqliteCanvasFileStore';

// Reading a dropped/pasted/picked file into an element, and getting the bytes back out
// of SQLite for rendering. Kept apart from the components so all three entry points —
// the toolbar picker, drag and drop, and paste — go through one path.

export type LoadedImage = {
  fileId: string;
  mimeType: string;
  bytes: Uint8Array;
  naturalW: number;
  naturalH: number;
};

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

// Natural dimensions come from decoding the image, not from any metadata: an element
// needs a real aspect ratio at creation time or it would be placed as a square and snap
// to the right shape a frame later.
export async function readImageFile(file: File): Promise<LoadedImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const url = URL.createObjectURL(file);
  try {
    const size = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => reject(new Error('could not decode image'));
      img.src = url;
    });
    return {
      fileId: hashBytes(bytes),
      mimeType: file.type,
      bytes,
      naturalW: size.w,
      naturalH: size.h,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Persists the bytes, then builds the element. In that order: an element referencing a
// file that failed to save would render as a permanent blank.
export async function insertImage(
  file: File,
  at: Point,
  style: ElementStyle,
): Promise<ImageElement> {
  const loaded = await readImageFile(file);
  await sqliteCanvasFileStore.put({
    id: loaded.fileId,
    mimeType: loaded.mimeType,
    data: loaded.bytes,
  });
  return createImage(style, at, loaded);
}

// Object URLs rather than data URLs: a base64 data URL inflates the bytes by a third and
// keeps the whole image in a JS string, where an object URL hands the decoder the blob
// directly. Cached across canvases by fileId, since the same picture may appear in many.
const urlCache = new Map<string, string>();

async function urlFor(fileId: string): Promise<string | null> {
  const cached = urlCache.get(fileId);
  if (cached) return cached;
  const file = await sqliteCanvasFileStore.get(fileId);
  if (!file) return null;
  const url = URL.createObjectURL(new Blob([file.data], { type: file.mimeType }));
  urlCache.set(fileId, url);
  return url;
}

// Resolves every image in the scene to a displayable URL. Returns a new Map as each one
// arrives so images appear progressively rather than all at once at the end.
export function useImageUrls(elements: CanvasElement[]): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());

  // Joined into a primitive so the effect re-runs when the *set* of images changes, not
  // on every unrelated edit to the scene.
  const fileIds = elements
    .filter((el): el is ImageElement => el.kind === 'image')
    .map((el) => el.fileId)
    .sort()
    .join(',');

  useEffect(() => {
    let cancelled = false;
    const ids = fileIds ? fileIds.split(',') : [];
    if (ids.length === 0) {
      setUrls(new Map());
      return;
    }
    void Promise.all(
      ids.map(async (id) => [id, await urlFor(id)] as const),
    ).then((pairs) => {
      if (cancelled) return;
      const next = new Map<string, string>();
      for (const [id, url] of pairs) if (url) next.set(id, url);
      setUrls(next);
    });
    return () => {
      cancelled = true;
    };
  }, [fileIds]);

  return urls;
}
