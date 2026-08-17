import { useEffect, useState, type ReactNode } from 'react';
import type { Canvas, Task, Routine, Note, Folder } from 'kaori-core';
import { TONE_OPTIONS, ACCENT_OPTIONS, getColors } from 'kaori-core';
import { getVersion } from '@tauri-apps/api/app';
import type { useSettings } from '../../hooks/useSettings';
import type { useProfile } from '../../hooks/useProfile';
import { cancelAll, rescheduleAll, requestNotificationAuth } from '../../native/notifications';
import { exportData } from '../../native/export';
import { OptionPicker } from './OptionPicker';
import { ToggleSwitch } from './ToggleSwitch';
import { ProfileCard } from './ProfileCard';
import { ArchivedView } from './ArchivedView';
import { Underline } from '../Underline';

// Picks just the fields each hook contributes rather than intersecting their full
// return types — useSettings/useProfile both return `loaded`/`refresh` with different
// signatures (Settings vs Profile), which an intersection can't simultaneously satisfy.
type Props = Pick<ReturnType<typeof useSettings>, 'settings' | 'updateSettings'> &
  Pick<ReturnType<typeof useProfile>, 'profile' | 'updateName'> & {
    tasks: Task[];
    routines: Routine[];
    notes: Note[];
    folders: Folder[];
    canvases: Canvas[];
    archiveNote: (id: string, archived: boolean) => void | Promise<void>;
    archiveTask: (id: string, archived: boolean) => void | Promise<void>;
    archiveRoutine: (id: string, archived: boolean) => void | Promise<void>;
    archiveFolder: (id: string, archived: boolean) => void | Promise<void>;
    archiveCanvas: (id: string, archived: boolean) => void | Promise<void>;
  };

function accentDot(accent: (typeof ACCENT_OPTIONS)[number]['value']): string {
  // getColors()'s `amber` field always holds the *selected accent*'s own hex,
  // independent of tone — so this gets each option's representative swatch color
  // without kaori-core needing to export the private per-accent hex table directly.
  return getColors('warm-ink', accent).amber;
}

function daysActive(notes: Note[]): number {
  const active = notes.filter((n) => !n.archived);
  if (active.length === 0) return 0;
  const oldest = active.reduce((min, n) => (n.createdAt < min ? n.createdAt : min), active[0].createdAt);
  return Math.floor((Date.now() - new Date(oldest).getTime()) / 86_400_000);
}

// Flat screen (no route/sidebar-entry split — everything lives under one Settings nav
// item), with an internal view toggle for the archived-items browser, same pattern
// FoldersSection/TasksSection/etc. already use for list/detail switching.
export function SettingsSection({
  settings,
  updateSettings,
  profile,
  updateName,
  tasks,
  routines,
  notes,
  folders,
  canvases,
  archiveNote,
  archiveTask,
  archiveRoutine,
  archiveFolder,
  archiveCanvas,
}: Props) {
  const [version, setVersion] = useState('');
  const [view, setView] = useState<'main' | 'archived'>('main');

  useEffect(() => {
    getVersion().then(setVersion);
  }, []);

  async function handleNotificationsToggle(enabled: boolean) {
    await updateSettings({ notificationsEnabled: enabled });
    if (!enabled) {
      await cancelAll(tasks, routines);
    } else {
      const granted = await requestNotificationAuth();
      if (granted) await rescheduleAll(tasks, routines);
    }
  }

  async function handleExport() {
    await exportData({ folders, notes, tasks, routines, profile });
  }

  if (view === 'archived') {
    return (
      <ArchivedView
        notes={notes}
        tasks={tasks}
        routines={routines}
        folders={folders}
        canvases={canvases}
        onRestoreNote={(id) => archiveNote(id, false)}
        onRestoreTask={(id) => archiveTask(id, false)}
        onRestoreRoutine={(id) => archiveRoutine(id, false)}
        onRestoreFolder={(id) => archiveFolder(id, false)}
        onRestoreCanvas={(id) => archiveCanvas(id, false)}
        onBack={() => setView('main')}
      />
    );
  }

  const archivedCount =
    notes.filter((n) => n.archived).length +
    tasks.filter((t) => t.archived).length +
    routines.filter((r) => r.archived).length +
    folders.filter((f) => f.archived).length +
    canvases.filter((c) => c.archived).length;

  const activeNotes = notes.filter((n) => !n.archived);
  const activeTasks = tasks.filter((t) => !t.archived);
  const activeRoutines = routines.filter((r) => !r.archived);
  const activeFolders = folders.filter((f) => !f.archived);

  return (
    <div className="h-full overflow-y-auto px-8 py-8">
      <h1 className="text-lg font-kalam font-bold text-cream">settings</h1>
      <Underline width={48} className="mb-6 mt-1 text-amber" />

      <ProfileCard
        profile={profile}
        updateName={updateName}
        stats={{
          notes: activeNotes.length,
          tasks: activeTasks.length,
          routines: activeRoutines.length,
          folders: activeFolders.length,
          daysActive: daysActive(notes),
        }}
      />

      <section className="mb-8">
        <h2 className="text-xs uppercase tracking-wide text-ink4">feel</h2>
        <Underline width={28} className="mb-3 mt-1 text-amber" />
        <div className="divide-y divide-line rounded-2xl border border-line">
          <Row label="theme">
            <OptionPicker value={settings.tone} options={TONE_OPTIONS} onChange={(tone) => updateSettings({ tone })} />
          </Row>
          <Row label="accent">
            <OptionPicker
              value={settings.accent}
              options={ACCENT_OPTIONS}
              onChange={(accent) => updateSettings({ accent })}
              renderDot={accentDot}
            />
          </Row>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xs uppercase tracking-wide text-ink4">notifications</h2>
        <Underline width={28} className="mb-3 mt-1 text-amber" />
        <div className="divide-y divide-line rounded-2xl border border-line">
          <Row label="reminders">
            <ToggleSwitch
              value={settings.notificationsEnabled}
              onChange={handleNotificationsToggle}
              label="reminders"
            />
          </Row>
          <Row label="remind me">
            <span className="text-sm text-ink4">set per task</span>
          </Row>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xs uppercase tracking-wide text-ink4">archive</h2>
        <Underline width={28} className="mb-3 mt-1 text-amber" />
        <div className="rounded-2xl border border-line">
          <Row label={`${archivedCount} archived item${archivedCount === 1 ? '' : 's'}`}>
            <button
              type="button"
              onClick={() => setView('archived')}
              className="text-sm text-ink3 hover:text-ink"
            >
              view
            </button>
          </Row>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xs uppercase tracking-wide text-ink4">sync</h2>
        <Underline width={28} className="mb-3 mt-1 text-amber" />
        <div className="divide-y divide-line rounded-2xl border border-line">
          <div className="flex items-center justify-between px-4 py-3.5">
            <div>
              <p className="text-sm text-ink">cloud — synced</p>
              <p className="text-xs text-ink4">just now · all {activeNotes.length} notes</p>
            </div>
            {/* Decorative, same as mobile's <CustomSwitch value={true} /> with no
                onValueChange — no real cloud-sync backend exists yet (a later phase in
                the roadmap); this is a deliberate placeholder, not a bug. */}
            <ToggleSwitch value={true} onChange={() => {}} label="cloud sync (placeholder)" />
          </div>
          <Row label="export data">
            <button type="button" onClick={handleExport} className="text-sm text-ink3 hover:text-ink">
              export
            </button>
          </Row>
        </div>
      </section>

      <p className="pt-2 text-center text-xs text-ink4">
        <span className="text-ink3">kaori</span>
        {version && ` · v${version}`}
      </p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 py-3.5">
      <span className="text-sm text-ink">{label}</span>
      {children}
    </div>
  );
}
