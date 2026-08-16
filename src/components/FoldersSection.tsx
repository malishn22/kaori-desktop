import { useState } from 'react';
import type { useFolders } from '../hooks/useFolders';
import type { useNotes } from '../hooks/useNotes';
import type { useTasks } from '../hooks/useTasks';
import { FolderList } from './folders/FolderList';
import { FolderDetail } from './folders/FolderDetail';

type View = { screen: 'list' } | { screen: 'detail'; folderId: string | null };

type Props = ReturnType<typeof useFolders> & {
  notes: ReturnType<typeof useNotes>['notes'];
  tasks: ReturnType<typeof useTasks>['tasks'];
};

export function FoldersSection({
  folders,
  notes,
  tasks,
  addFolder,
  renameFolder,
  updateFolderColor,
  pinFolder,
  archiveFolder,
  deleteFolder,
  reorderFolders,
}: Props) {
  const [view, setView] = useState<View>({ screen: 'list' });

  if (view.screen === 'detail') {
    const folder = view.folderId ? (folders.find((f) => f.id === view.folderId) ?? null) : null;
    return (
      <FolderDetail
        folder={folder}
        notes={notes}
        tasks={tasks}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (name, color, note) => {
          await addFolder(name, color, note);
          setView({ screen: 'list' });
        }}
        onRename={renameFolder}
        onColorChange={updateFolderColor}
        onPin={pinFolder}
        onArchive={archiveFolder}
        onDelete={async (id) => {
          await deleteFolder(id);
          setView({ screen: 'list' });
        }}
      />
    );
  }

  return (
    <FolderList
      folders={folders}
      notes={notes}
      tasks={tasks}
      onSelect={(id) => setView({ screen: 'detail', folderId: id })}
      onNew={() => setView({ screen: 'detail', folderId: null })}
      onReorder={reorderFolders}
      onPin={pinFolder}
    />
  );
}
