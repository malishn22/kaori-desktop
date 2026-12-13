import { useEffect, useState } from 'react';
import { api, type ImportReport } from '../api';
import { useSettings } from '../settings';
import { useCollections } from '../collections';
import { askForReminders, phoneNotificationsAllowed, syncPhoneReminders } from '../phoneReminders';
import { ErrorLine, PageHeader, SectionTitle } from '../components/Chrome';
import { fieldClass } from '../components/Menu';
import { KeySection } from '../components/KeySection';

// Past this many characters the import box shows a summary instead of the text.
const BIG = 2000;

const smallButton ='rounded-lg px-3 py-1.5 text-[13px] text-ink2 hover:bg-field disabled:text-ink4';

export function SettingsPage({ back }: { back: () => void }) {
  const { settings, update } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  // Android only: false when the phone blocks Kaori's notifications.
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    void phoneNotificationsAllowed().then(setAllowed);
  }, []);

  useEffect(() => {
    setName(settings?.name ?? '');
  }, [settings?.name]);

  async function attempt(change: () => Promise<unknown>) {
    try {
      await change();
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  if (!settings) return null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" onPrev={back} />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 pb-6">
          <SectionTitle>Name</SectionTitle>
          <form
            className="flex gap-2 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              void attempt(() => update({ name }));
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className={fieldClass}
            />
            <button type="submit" disabled={name.trim() === settings.name} className={smallButton}>
              Save
            </button>
          </form>

          <SectionTitle>Reminders</SectionTitle>
          <label className="flex items-center gap-3 px-1 py-1 text-[14px] text-ink">
            <input
              type="checkbox"
              checked={settings.reminders}
              onChange={(e) =>
                void attempt(async () => {
                  const on = e.target.checked;
                  await update({ reminders: on });
                  if (on) setAllowed(await askForReminders());
                  else syncPhoneReminders();
                })
              }
              className="size-4 accent-[var(--color-accent)]"
            />
            Notify me when a reminder is due
          </label>
          <p className="px-1 text-[12px] text-ink4">
            On desktop, reminders arrive while Kaori is open. On the phone, they arrive even when
            it's closed.
          </p>
          {settings.reminders && allowed === false && (
            <p className="px-1 pt-1 text-[12px] text-danger">
              The phone is blocking Kaori's notifications. Allow them in Android Settings → Apps →
              Kaori → Notifications.
            </p>
          )}

          <SectionTitle>Key</SectionTitle>
          <KeySection onError={setError} />

          <SectionTitle>Import from the old Kaori</SectionTitle>
          <ImportSection />

          <SectionTitle>Dictation</SectionTitle>
          <p className="px-1 text-[12px] text-ink4">
            Use your device's own voice typing in any text box: the mic on the phone keyboard,
            Win + H on Windows, or Fn twice on a Mac.
          </p>
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
    </div>
  );
}

// Paste (or pick) the JSON from the old app's "export data", preview what it would do, then
// import. Archived items are left out unless asked for; importing again later adds them
// without duplicating anything.
function ImportSection() {
  const [raw, setRaw] = useState('');
  const [preview, setPreview] = useState<ImportReport | null>(null);
  const [done, setDone] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  // Bumped to empty the (uncontrolled) box after an import.
  const [boxKey, setBoxKey] = useState(0);
  const { refresh } = useCollections();

  const reset = () => {
    setPreview(null);
    setDone(null);
  };
  const take = (text: string) => {
    setRaw(text);
    reset();
  };

  async function go(dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const report = await api.importOldApp(raw, dryRun, includeArchived);
      if (dryRun) {
        setPreview(report);
      } else {
        setDone(report);
        setPreview(null);
        setRaw('');
        setBoxKey((k) => k + 1);
        await refresh();
        syncPhoneReminders();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-1">
      <p className="mb-2 text-[12px] text-ink4">
        In the old app, open your profile and tap Export data, then paste the text here or pick
        the saved file.
      </p>
      {/* An export is megabytes of JSON: kept in state only, never as the text of a box —
          laying that out made pasting crawl on the phone. The box is uncontrolled and goes
          away once something big is in; a pasted export is caught before it is inserted. */}
      {raw.length > BIG ? (
        <div className="mb-1 flex items-center gap-2 rounded-lg bg-field px-3 py-2 text-[12px] text-ink2">
          <span className="min-w-0 flex-1 truncate">
            Export ready · {Math.max(1, Math.round(raw.length / 1024))} KB
          </span>
          <button type="button" onClick={() => take('')} className="text-ink4 hover:text-ink2">
            Clear
          </button>
        </div>
      ) : (
        <textarea
          key={boxKey}
          defaultValue={raw}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (text.length > BIG) {
              e.preventDefault();
              take(text);
            }
          }}
          onChange={(e) => take(e.target.value)}
          placeholder='{"exportedAt": …'
          rows={3}
          className="mb-1 w-full resize-y rounded-lg bg-field px-3 py-2 font-mono text-[12px] text-ink2 outline-none placeholder:text-ink4"
        />
      )}
      <div className="flex flex-wrap items-center gap-1">
        <label className={`${smallButton} cursor-pointer`}>
          Pick file
          <input
            type="file"
            accept=".json,.txt,application/json,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // picking the same file again still fires
              if (file) void file.text().then(take);
            }}
          />
        </label>
        <button type="button" disabled={!raw.trim() || busy} onClick={() => void go(true)} className={smallButton}>
          Preview
        </button>
        <button
          type="button"
          disabled={!preview || busy}
          onClick={() => void go(false)}
          className="rounded-lg px-3 py-1.5 text-[13px] text-accent hover:bg-field disabled:text-ink4"
        >
          Import
        </button>
        <label className="ml-auto flex items-center gap-2 text-[12px] text-ink3">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPreview(null);
            }}
            className="accent-[var(--color-accent)]"
          />
          Include archived
        </label>
      </div>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {(preview ?? done) && <Report report={(preview ?? done)!} />}
    </div>
  );
}

function Report({ report }: { report: ImportReport }) {
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const lines = [
    `${plural(report.notes, 'note')}, turned into ${plural(report.bullets, 'bullet')} with the task lists`,
    plural(report.tasks, 'action'),
    plural(report.collections, 'collection'),
    `${plural(report.habits, 'habit')}, ${plural(report.habitTicks, 'ticked day')}`,
  ];
  return (
    <div className="mt-3 border-t border-line pt-2 text-[13px] text-ink2">
      <p className="mb-1 text-[12px] text-ink3">{report.dryRun ? 'Would import' : 'Imported'}</p>
      <ul className="space-y-0.5">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
        {report.name && <li>Your name, {report.name}</li>}
        {report.skipped > 0 && <li className="text-ink4">{report.skipped} already imported, skipped</li>}
        {report.archivedSkipped > 0 && (
          <li className="text-ink4">{plural(report.archivedSkipped, 'archived item')} left out</li>
        )}
      </ul>
    </div>
  );
}
