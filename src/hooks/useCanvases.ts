import { useCallback, useEffect, useState } from 'react';
import type { Canvas } from 'kaori-core';
import { createCanvasActions } from 'kaori-core';
import { sqliteCanvasAdapter } from '../storage/sqliteCanvasAdapter';
import { sqliteCanvasSceneStore } from '../storage/sqliteCanvasSceneStore';
import { pruneOrphanedCanvasFiles } from '../storage/sqliteCanvasFileStore';

const canvasActions = createCanvasActions(sqliteCanvasAdapter, sqliteCanvasSceneStore);

// Same thin React binding as useNotes: reload the full list after every mutation. The
// list only ever holds metadata (sqliteCanvasAdapter never selects the scene column), so
// a refresh stays cheap no matter how large the drawings get.
export function useCanvases() {
  const [canvases, setCanvases] = useState<Canvas[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const list = await sqliteCanvasAdapter.list();
    setCanvases(list);
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  // Unlike notes, a canvas row is created up front rather than on first save — there's
  // no "empty canvas" the way there's an empty note, and the editor needs a real id to
  // save a scene against from the very first stroke.
  const addCanvas = useCallback(
    async (title: string) => {
      const canvas = await canvasActions.addCanvas(title, null);
      await refresh();
      return canvas;
    },
    [refresh],
  );

  const updateCanvas = useCallback(
    async (id: string, patch: Partial<Pick<Canvas, 'title' | 'folder' | 'pinned' | 'links'>>) => {
      await canvasActions.updateCanvas(id, patch);
      await refresh();
    },
    [refresh],
  );

  // Called after a scene save so the list's "edited" time tracks drawing, not just
  // renaming. Deliberately does not refresh: it fires on a debounce while the editor is
  // open, and re-rendering the list underneath it every few seconds buys nothing.
  const touchCanvas = useCallback(async (id: string) => {
    await canvasActions.touchCanvas(id);
  }, []);

  const deleteCanvas = useCallback(
    async (id: string) => {
      await canvasActions.deleteCanvas(id);
      // Awaited before pruning, so the deleted canvas's scene is already gone and its
      // images read as orphaned. Safe here because deleting closes the editor — see the
      // timing note on pruneOrphanedCanvasFiles.
      await pruneOrphanedCanvasFiles();
      await refresh();
    },
    [refresh],
  );

  const archiveCanvas = useCallback(
    async (id: string, archived: boolean) => {
      await canvasActions.archiveCanvas(id, archived);
      await refresh();
    },
    [refresh],
  );

  const pinCanvas = useCallback(
    async (id: string, pinned: boolean) => {
      await canvasActions.pinCanvas(id, pinned);
      await refresh();
    },
    [refresh],
  );

  return {
    canvases,
    loaded,
    addCanvas,
    updateCanvas,
    touchCanvas,
    deleteCanvas,
    archiveCanvas,
    pinCanvas,
    refresh,
  };
}
