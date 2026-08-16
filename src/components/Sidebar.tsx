import type { ComponentType } from 'react';
import { CircleIcon, TaskIcon, RoutineIcon, FolderIcon, SettingsIcon } from '../assets/icons';

export type Section = 'notes' | 'tasks' | 'routines' | 'folders';

type Props = {
  current: Section;
  onSelect: (section: Section) => void;
};

const ITEMS: { key: Section; label: string; Icon: ComponentType<{ size?: number; className?: string }> }[] = [
  { key: 'notes', label: 'notes', Icon: CircleIcon },
  { key: 'tasks', label: 'tasks', Icon: TaskIcon },
  { key: 'routines', label: 'routines', Icon: RoutineIcon },
  { key: 'folders', label: 'folders', Icon: FolderIcon },
];

// Left sidebar — the conventional desktop-app navigation pattern, replacing kaori-app's
// bottom tab bar. Settings is an inert disabled stub for now (nothing to configure yet
// — theme/notification settings aren't part of this phase); a disabled affordance
// signals "coming later" without building a screen with no functional surface.
export function Sidebar({ current, onSelect }: Props) {
  return (
    <nav className="flex h-screen w-48 shrink-0 flex-col justify-between border-r border-line bg-paper">
      <ul className="pt-4">
        {ITEMS.map(({ key, label, Icon }) => {
          const active = key === current;
          return (
            <li key={key}>
              <button
                onClick={() => onSelect(key)}
                className={`flex w-full items-center gap-3 px-5 py-2.5 text-sm ${
                  active ? 'text-amber' : 'text-ink3 hover:text-ink'
                }`}
              >
                <Icon size={18} />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        disabled
        aria-label="settings (coming later)"
        className="flex items-center gap-3 px-5 py-4 text-sm text-ink4 opacity-40"
      >
        <SettingsIcon size={18} />
        settings
      </button>
    </nav>
  );
}
