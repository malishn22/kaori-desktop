import { useState } from 'react';
import type { Folder, Note, Task } from 'kaori-core';
import { useShortcuts } from '../hooks/useShortcuts';
import type { EntryActions } from './entryMenus';
import { FolderList } from './folders/FolderList';
import { NewFolder } from './folders/NewFolder';

type Props = {
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  actions: EntryActions;
  onOpen: (id: string) => void;
  onCreate: (name: string, color: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
};

// The page to add folders and put them in order. What is in one is shown by FolderEntries.
export function FoldersSection({ onCreate, ...list }: Props) {
  const [creating, setCreating] = useState(false);
  useShortcuts({ 'mod+n': () => setCreating(true) });

  if (creating) return <NewFolder onBack={() => setCreating(false)} onCreate={onCreate} />;
  return <FolderList {...list} onNew={() => setCreating(true)} />;
}
