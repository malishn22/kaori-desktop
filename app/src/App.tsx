import { useState } from 'react';
import { monthStart, today } from './dates';
import { TabBar, type Page } from './components/TabBar';
import { DailyPage } from './pages/DailyPage';
import { MonthlyPage } from './pages/MonthlyPage';
import { FuturePage } from './pages/FuturePage';

// The app frame: one page at a time, with the tab bar to move between the logs. The day and
// month being viewed live here so switching tabs comes back to the same place.
export function App() {
  const [page, setPage] = useState<Page>('daily');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(() => monthStart(today()));

  return (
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
      </div>
      <TabBar page={page} onChange={setPage} />
    </div>
  );
}
