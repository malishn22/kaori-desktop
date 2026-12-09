import { useEffect, useState } from 'react';
import { api, type Accent, type ImportReport, type Tone } from '../api';
import { ACCENTS, TONES, useSettings } from '../settings';
import { useCollections } from '../collections';
import { syncPhoneReminders } from '../phoneReminders';
import { ErrorLine, PageHeader, SectionTitle } from '../components/Chrome';

export function SettingsPage({ back }: { back: () => void }) {
  const { settings, update } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  useEffect(() => setName(settings?.name ?? ''), [settings?.name]);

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
      <PageHeader title="settings" subtitle={settings.name || null} onPrev={back} />
      <main className="flex-1 overflow-y-auto px-5 py-3">
        <SectionTitle>you</SectionTitle>
        <form
          className="mb-6 flex gap-2 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            void attempt(() => update({ name }));
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="your name"
            className="h-10 min-w-0 flex-1 rounded-2xl border border-line2 bg-paper px-4 text-[15px] text-ink outline-none placeholder:text-ink4 focus:border-amber/40"
          />
          <button
            type="submit"
            disabled={name.trim() === settings.name}
            className="h-10 rounded-full bg-amber/15 px-4 text-sm text-amber disabled:opacity-40"
          >
            save
          </button>
        </form>

        <SectionTitle>theme</SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2 px-2">
          {(Object.keys(TONES) as Tone[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => void attempt(() => update({ tone: t }))}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                settings.tone === t ? 'border-amber text-ink' : 'border-line2 text-ink3'
              }`}
            >
              <span
                className="size-4 rounded-full border border-line2"
                style={{ background: TONES[t].paper }}
              />
              {TONES[t].label}
            </button>
          ))}
        </div>
        <div className="mb-6 flex flex-wrap gap-2 px-2">
          {(Object.keys(ACCENTS) as Accent[]).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => void attempt(() => update({ accent: a }))}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                settings.accent === a ? 'border-amber text-ink' : 'border-line2 text-ink3'
              }`}
            >
              <span className="size-4 rounded-full" style={{ background: ACCENTS[a].color }} />
              {ACCENTS[a].label}
            </button>
          ))}
        </div>

        <SectionTitle>reminders</SectionTitle>
        <label className="mb-1 flex items-center gap-3 px-2 text-sm text-ink2">
          <input
            type="checkbox"
            checked={settings.reminders}
            onChange={(e) =>
              void attempt(async () => {
                await update({ reminders: e.target.checked });
                syncPhoneReminders();
              })
            }
            className="size-4 accent-[var(--color-amber)]"
          />
          notify me when a bullet&apos;s reminder is due
        </label>
        <p className="mb-6 px-2 text-xs text-ink4">
          on desktop, reminders arrive while kaori is open. on the phone they arrive even when it
          is closed.
        </p>

        <SectionTitle>import from the old kaori</SectionTitle>
        <ImportSection />

        <SectionTitle>dictation</SectionTitle>
        <p className="mb-6 px-2 text-xs text-ink4">
          use your device&apos;s own voice typing in any text box: the mic on the phone keyboard,
          Win + H on Windows, or Fn twice on a Mac.
        </p>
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
  const { refresh } = useCollections();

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
    <div className="mb-6 px-2">
      <p className="mb-2 text-xs text-ink4">
        in the old app: profile → export data, then paste the text here or pick the saved file.
      </p>
      <textarea
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          setPreview(null);
          setDone(null);
        }}
        placeholder='{"exportedAt": …'
        rows={4}
        className="mb-2 w-full resize-y rounded-xl border border-line2 bg-paper px-3 py-2 font-mono text-xs text-ink2 outline-none placeholder:text-ink4 focus:border-amber/40"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded-full border border-line2 px-3 py-1.5 text-xs text-ink3 hover:text-ink">
          pick file…
          <input
            type="file"
            accept=".json,.txt,application/json,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => {
                setRaw(text);
                setPreview(null);
                setDone(null);
              });
            }}
          />
        </label>
        <button
          type="button"
          disabled={!raw.trim() || busy}
          onClick={() => void go(true)}
          className="rounded-full border border-line2 px-3 py-1.5 text-xs text-ink2 disabled:opacity-40"
        >
          preview
        </button>
        <button
          type="button"
          disabled={!preview || busy}
          onClick={() => void go(false)}
          className="rounded-full bg-amber/15 px-3 py-1.5 text-xs text-amber disabled:opacity-40"
        >
          import
        </button>
        <label className="flex items-center gap-2 text-xs text-ink3">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPreview(null);
            }}
            className="accent-[var(--color-amber)]"
          />
          include archived items
        </label>
      </div>
      {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
      {(preview ?? done) && <Report report={(preview ?? done)!} />}
    </div>
  );
}

function Report({ report }: { report: ImportReport }) {
  const lines = [
    [report.notes, 'note', 'converted into bullets'],
    [report.tasks, 'task', 'as task bullets'],
    [report.collections, 'collection', 'from folders (and one "routines" habit tracker)'],
    [report.habits, 'habit', `from routines, with ${report.habitTicks} ticked days`],
  ] as const;
  return (
    <div className="mt-3 rounded-xl border border-line bg-bg2/60 px-3 py-2 text-sm text-ink2">
      <p className="mb-1 text-xs uppercase tracking-wider text-ink4">
        {report.dryRun ? 'would import' : 'imported'}
      </p>
      <ul className="space-y-0.5">
        {lines.map(([n, what, how]) => (
          <li key={what}>
            {n} {what}
            {n === 1 ? '' : 's'} <span className="text-ink4">{how}</span>
          </li>
        ))}
        {report.name && <li>your name, {report.name}</li>}
        {report.skipped > 0 && (
          <li className="text-ink4">{report.skipped} already imported earlier, skipped</li>
        )}
        <li className="text-ink4">{report.bullets} bullets in all from notes and task lists</li>
        {report.archivedSkipped > 0 && (
          <li className="text-ink4">
            {report.archivedSkipped} archived item{report.archivedSkipped === 1 ? '' : 's'} left
            out
          </li>
        )}
      </ul>
    </div>
  );
}
