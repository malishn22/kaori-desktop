import type { Folder, Note, Routine, Task } from 'kaori-core';
import { computeDisplayStrings } from 'kaori-core';
import { FolderIcon, RoutineIcon } from '../assets/icons';
import { FolderTag } from './FolderTag';
import { KindSymbol } from './KindSymbol';
import { Column, Page } from './Page';
import { ArchivedItem, RoutineDays } from './entries';

type Props = {
  notes: Note[];
  tasks: Task[];
  routines: Routine[];
  folders: Folder[];
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
};

// What was archived, finished actions included. Restoring a folder restores what is in it.
export function ArchivePage({ notes, tasks, routines, folders, onRestore, onDelete }: Props) {
  const item = (id: string) => ({ id, onRestore: () => onRestore(id), onDelete: () => onDelete(id) });

  function details(first: string | null, folderId: string | null) {
    const folder = folders.find((f) => f.id === folderId);
    if (!first && !folder) return undefined;
    return (
      <>
        {first && <span className="shrink-0">{first}</span>}
        {first && folder && <span>·</span>}
        {folder && <FolderTag folder={folder} />}
      </>
    );
  }

  const left = [
    ...folders
      .filter((f) => f.archived)
      .map((f) => (
        <ArchivedItem
          key={f.id}
          {...item(f.id)}
          bullet={
            <span style={{ color: f.color }}>
              <FolderIcon size={15} className="stroke-2" />
            </span>
          }
          text={f.name}
        />
      )),
    ...routines
      .filter((r) => r.archived)
      .map((r) => (
        <ArchivedItem
          key={r.id}
          {...item(r.id)}
          bullet={<RoutineIcon size={14} className="text-ink3" />}
          text={r.title}
          links={r.links}
          meta={<RoutineDays routine={r} />}
        />
      )),
    ...tasks
      .filter((t) => t.archived || t.done)
      .map((t) => (
        <ArchivedItem
          key={t.id}
          {...item(t.id)}
          bullet={<KindSymbol kind="action" />}
          text={t.title}
          links={t.links}
          meta={details(t.done ? 'done' : null, t.folder)}
        />
      )),
  ];

  const right = notes
    .filter((n) => n.archived)
    .map((n) => {
      const { date, time } = computeDisplayStrings(n.createdAt);
      return (
        <ArchivedItem
          key={n.id}
          {...item(n.id)}
          bullet={<KindSymbol kind={n.kind ?? 'note'} />}
          text={n.text}
          links={n.links}
          meta={details(`${date} · ${time}`, n.folder)}
        />
      );
    });

  return (
    <Page
      title="archive"
      left={
        <Column title="folders, routines and actions" empty="nothing archived">
          {left}
        </Column>
      }
      right={
        <Column title="notes" empty="nothing archived">
          {right}
        </Column>
      }
    />
  );
}
