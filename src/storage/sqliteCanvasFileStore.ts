import Database from '@tauri-apps/plugin-sql';
import type { CanvasFile, CanvasFileStorage } from 'kaori-core';

// Image bytes, in their own table (migration 6) rather than inside the scene blob — a
// scene is rewritten on every debounced save and a photo would ride along on each one.
const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

// Base64 in a TEXT column rather than a real BLOB. The SQL plugin has no binary binding:
// handing it a number array serializes to the *string* "[137,80,78,...]", which reads
// back as that string, decodes to garbage, and renders as a broken-image icon — while
// costing four bytes of decimal per byte of image. Base64 costs 1.33x and survives the
// round trip intact.
type FileRow = { id: string; mime_type: string; data: string };

// Chunked: String.fromCharCode(...bytes) spreads every byte as an argument, which blows
// the call stack somewhere around a few hundred kilobytes — i.e. on exactly the real
// photos this needs to handle.
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

// Rows written before the base64 fix hold that JSON array string. Decoding them here
// means an image pasted under the old code starts working on reload rather than staying
// permanently broken.
function decodeStored(text: string): Uint8Array {
  if (text.startsWith('[')) {
    try {
      return Uint8Array.from(JSON.parse(text) as number[]);
    } catch {
      return new Uint8Array();
    }
  }
  return fromBase64(text);
}

export const sqliteCanvasFileStore: CanvasFileStorage = {
  async get(id) {
    const db = await getDb();
    const rows = await db.select<FileRow[]>(
      'SELECT id, mime_type, data FROM canvas_files WHERE id = $1',
      [id],
    );
    if (rows.length === 0) return null;
    return {
      id: rows[0].id,
      mimeType: rows[0].mime_type,
      data: decodeStored(rows[0].data),
    };
  },

  async put(file: CanvasFile) {
    const db = await getDb();
    // OR REPLACE rather than OR IGNORE. The id is a content hash, so re-saving the same
    // image is already a no-op in content — but IGNORE would also skip a row written in
    // an older, broken encoding, leaving it permanently unreadable with no way to heal it
    // short of deleting the row by hand.
    await db.execute(
      `INSERT OR REPLACE INTO canvas_files (id, mime_type, data, created_at)
       VALUES ($1, $2, $3, $4)`,
      [file.id, file.mimeType, toBase64(file.data), new Date().toISOString()],
    );
  },

  async prune(referencedIds) {
    const db = await getDb();
    if (referencedIds.length === 0) {
      await db.execute('DELETE FROM canvas_files');
      return;
    }
    // Placeholders are generated rather than interpolated — an id is a hash here, but
    // building SQL by concatenation is a habit worth not having.
    const placeholders = referencedIds.map((_, i) => `$${i + 1}`).join(', ');
    await db.execute(
      `DELETE FROM canvas_files WHERE id NOT IN (${placeholders})`,
      referencedIds,
    );
  },
};
