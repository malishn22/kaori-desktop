import Database from '@tauri-apps/plugin-sql';
import type { CanvasScene, CanvasSceneStorage } from 'kaori-core';
import { parseScene, serializeScene } from 'kaori-core';

// The other half of the `canvases` table: sqliteCanvasAdapter owns the metadata columns,
// this owns the `scene` blob. Kept as a separate module rather than extra adapter methods
// so the list path physically cannot pull a scene by accident.
const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

export const sqliteCanvasSceneStore: CanvasSceneStorage = {
  async get(canvasId) {
    const db = await getDb();
    const rows = await db.select<{ scene: string }[]>(
      'SELECT scene FROM canvases WHERE id = $1',
      [canvasId],
    );
    if (rows.length === 0) return null;
    // parseScene tolerates the '{}' column default (and anything malformed) by returning
    // an empty scene, so a never-saved canvas opens blank rather than erroring.
    return parseScene(rows[0].scene);
  },

  // Errors propagate deliberately — a dropped scene write loses the whole drawing with
  // nothing on screen to show for it, so the caller surfaces it rather than logging.
  async put(canvasId, scene: CanvasScene) {
    const db = await getDb();
    await db.execute('UPDATE canvases SET scene = $1, schema_version = $2 WHERE id = $3', [
      serializeScene(scene),
      scene.version,
      canvasId,
    ]);
  },

  // No-op by design: the scene lives in the canvas row, so deleting the canvas already
  // takes it. Implemented so createCanvasActions.deleteCanvas can call it unconditionally
  // and still be correct on mobile, where the scene is a separate AsyncStorage key.
  async remove() {},
};
