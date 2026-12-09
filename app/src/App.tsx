import { useState } from 'react';
import { monthStart, today } from './dates';
import { CollectionsProvider } from './collections';
import { TabBar, type Page } from './components/TabBar';
import { DailyPage } from './pages/DailyPage';
import { MonthlyPage } from './pages/MonthlyPage';
import { FuturePage } from './pages/FuturePage';
import { IndexPage } from './pages/IndexPage';
import { CollectionPage } from './pages/CollectionPage';

// The app frame: one page at a time, with the tab bar to move between the logs and the index.
// The day, month and open collection live here so switching tabs comes back to the same place.
export function App() {
  const [page, setPage] = useState<Page>('daily');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(() => monthStart(today()));
  const [collection, setCollection] = useState<string | null>(null);

  return (
    <CollectionsProvider>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1">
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
            (collection ? (
              <CollectionPage key={collection} id={collection} back={() => setCollection(null)} />
            ) : (
              <IndexPage open={setCollection} />
            ))}
        </div>
        <TabBar
          page={page}
          onChange={(p) => {
            // Tapping "index" again from inside a collection goes back to the list.
            if (p === 'index' && page === 'index') setCollection(null);
            setPage(p);
          }}
        />
      </div>
    </CollectionsProvider>
  );
}
