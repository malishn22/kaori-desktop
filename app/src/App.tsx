import { useEffect, useState } from 'react';
import type { Place } from './api';
import { monthStart, today } from './dates';
import { CollectionsProvider } from './collections';
import { ComposerProvider, useComposerState } from './composer';
import { SettingsProvider } from './settings';
import { SignifiersProvider } from './signifiers';
import { NavProvider } from './nav';
import { syncPhoneReminders } from './phoneReminders';
import { installBackButton, useBack } from './back';
import { BottomBar, type Page } from './components/BottomBar';
import { DailyPage } from './pages/DailyPage';
import { MonthlyPage } from './pages/MonthlyPage';
import { FuturePage } from './pages/FuturePage';
import { IndexPage } from './pages/IndexPage';
import { CollectionPage } from './pages/CollectionPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <SettingsProvider>
      <SignifiersProvider>
        <CollectionsProvider>
          <ComposerProvider>
            <Frame />
          </ComposerProvider>
        </CollectionsProvider>
      </SignifiersProvider>
    </SettingsProvider>
  );
}

// The app frame: one page at a time and the bottom bar. The day, month and open collection
// live here so switching tabs comes back to the same place.
function Frame() {
  const [page, setPage] = useState<Page>('daily');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(() => monthStart(today()));
  const [collection, setCollection] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const composer = useComposerState();

  // Open the page a bullet lives on (a search result, a thread).
  const goTo = (place: Place) => {
    composer.setOpen(false);
    setSettingsOpen(false);
    if (place.scope === 'day') {
      setDate(place.date);
      setPage('daily');
    } else if (place.scope === 'month') {
      setMonth(place.date);
      setPage('monthly');
    } else {
      setCollection(place.id);
      setPage('index');
    }
  };

  // Phones: make sure the OS has every pending reminder after an app start.
  useEffect(() => syncPhoneReminders(), []);
  useEffect(() => installBackButton(), []);

  // Android back, when nothing on top (a menu) takes it: close the composer, leave settings or
  // a collection, then go back to the daily log; from there the app closes.
  useBack(page !== 'daily', () => setPage('daily'));
  useBack(page === 'index' && (settingsOpen || collection !== null), () =>
    settingsOpen ? setSettingsOpen(false) : setCollection(null),
  );
  // Re-registered on every page change: the composer can stay open onto a page that just
  // opened (a new collection), and must still be what back closes first.
  useBack(composer.open, () => composer.setOpen(false), `${page}|${collection}|${settingsOpen}`);

  return (
    <NavProvider value={goTo}>
      <div className="flex h-full flex-col">
        {/* Touching the page closes the composer, back to the tabs. */}
        <div className="min-h-0 flex-1" onPointerDown={() => composer.setOpen(false)}>
          {page === 'daily' && <DailyPage date={date} setDate={setDate} />}
          {page === 'monthly' && (
            <MonthlyPage
              month={month}
              setMonth={setMonth}
              openDay={(d) => {
                setDate(d);
                setPage('daily');
              }}
            />
          )}
          {page === 'future' && <FuturePage />}
          {page === 'index' &&
            (settingsOpen ? (
              <SettingsPage back={() => setSettingsOpen(false)} />
            ) : collection ? (
              <CollectionPage key={collection} id={collection} back={() => setCollection(null)} />
            ) : (
              <IndexPage open={setCollection} openSettings={() => setSettingsOpen(true)} />
            ))}
        </div>
        <BottomBar
          page={page}
          onChange={(p) => {
            // Tapping "Index" again from inside a collection or settings goes back to the list.
            if (p === 'index' && page === 'index') {
              setCollection(null);
              setSettingsOpen(false);
            }
            setPage(p);
          }}
        />
      </div>
    </NavProvider>
  );
}
