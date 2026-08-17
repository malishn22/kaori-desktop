import { useState } from 'react';
import type { useCanvases } from '../../hooks/useCanvases';
import { CanvasList } from './CanvasList';
import { CanvasEditor } from './CanvasEditor';

type View = { screen: 'list' } | { screen: 'detail'; canvasId: string };
type Props = ReturnType<typeof useCanvases>;

// Same list/detail shape as NotesSection, with one difference: `detail` always carries a
// real id. A canvas row is created up front by onNew rather than on first save, because
// unlike a note there's no draft to hold in memory — the very first stroke needs somewhere
// to save to.
export function CanvasSection({
  canvases,
  addCanvas,
  updateCanvas,
  touchCanvas,
  deleteCanvas,
  archiveCanvas,
  pinCanvas,
  refresh,
}: Props) {
  const [view, setView] = useState<View>({ screen: 'list' });

  async function handleNew() {
    const canvas = await addCanvas('untitled');
    setView({ screen: 'detail', canvasId: canvas.id });
  }

  if (view.screen === 'detail') {
    const canvas = canvases.find((c) => c.id === view.canvasId);
    // Gone from under us (deleted in another view) — fall back to the list rather than
    // rendering an editor with no document.
    if (!canvas) {
      setView({ screen: 'list' });
      return null;
    }
    return (
      <CanvasEditor
        canvas={canvas}
        onBack={() => {
          setView({ screen: 'list' });
          // touchCanvas deliberately skips refreshing while the editor is open, so the
          // list's "edited" times are stale until this runs.
          void refresh();
        }}
        onRename={(id, title) => updateCanvas(id, { title })}
        onDelete={async (id) => {
          await deleteCanvas(id);
          setView({ screen: 'list' });
        }}
        onPin={pinCanvas}
        onArchive={async (id, archived) => {
          await archiveCanvas(id, archived);
          setView({ screen: 'list' });
        }}
        onSceneSaved={(id) => void touchCanvas(id)}
      />
    );
  }

  return (
    <CanvasList
      canvases={canvases}
      onSelect={(id) => setView({ screen: 'detail', canvasId: id })}
      onNew={handleNew}
      onPin={pinCanvas}
    />
  );
}
