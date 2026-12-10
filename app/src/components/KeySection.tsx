import { useState } from 'react';
import { api, type Signifier } from '../api';
import { useSignifiers } from '../signifiers';
import { EXPLORE } from './Bullet';
import { fieldClass } from './Menu';

const smallButton = 'rounded-lg px-3 py-1.5 text-[13px] text-ink2 hover:bg-field disabled:text-ink4';

// The method's own key, for reference: [glyph, meaning, how to type it].
const BUILT_IN: [string, string, string][] = [
  ['•', 'action', 'just type'],
  ['○', 'experience (● once it happened)', 'o '],
  ['–', 'note', '- '],
  ['=', 'mood or feeling', '= '],
  ['*', 'priority', '* '],
  ['!', 'inspiration', '! '],
  [EXPLORE, 'explore, look into it', '? '],
];

/** Settings → Key: the built-in key, and the user's own signifiers to add, edit or remove. */
export function KeySection({ onError }: { onError: (e: string | null) => void }) {
  const { signifiers, refresh } = useSignifiers();

  async function attempt(change: () => Promise<unknown>): Promise<boolean> {
    try {
      await change();
      onError(null);
      await refresh();
      return true;
    } catch (e) {
      onError(String(e));
      return false;
    }
  }

  return (
    <div className="px-1">
      <ul className="mb-3 space-y-0.5 text-[13px]">
        {BUILT_IN.map(([glyph, meaning, typed]) => (
          <li key={meaning} className="flex items-baseline gap-3">
            <span className="w-5 text-center text-accent">{glyph}</span>
            <span className="flex-1 text-ink2">{meaning}</span>
            <code className="text-[12px] text-ink4">{typed}</code>
          </li>
        ))}
      </ul>
      <p className="mb-2 text-[12px] text-ink4">
        Your own signifiers: a short symbol typed in front of a bullet (followed by a space), or
        set from its menu.
      </p>
      <ul className="space-y-1">
        {signifiers.map((s) => (
          <SignifierRow key={s.id} signifier={s} attempt={attempt} />
        ))}
        <NewSignifier attempt={attempt} />
      </ul>
    </div>
  );
}

type Attempt = (change: () => Promise<unknown>) => Promise<boolean>;

function SignifierRow({ signifier, attempt }: { signifier: Signifier; attempt: Attempt }) {
  const [symbol, setSymbol] = useState(signifier.symbol);
  const [meaning, setMeaning] = useState(signifier.meaning);
  const changed = symbol.trim() !== signifier.symbol || meaning.trim() !== signifier.meaning;
  return (
    <li className="flex items-center gap-2">
      <input
        value={symbol}
        onChange={(e) => setSymbol(e.target.value)}
        aria-label="symbol"
        className={`${fieldClass} w-12 flex-none text-center`}
      />
      <input value={meaning} onChange={(e) => setMeaning(e.target.value)} aria-label="meaning" className={fieldClass} />
      {changed ? (
        <button
          type="button"
          className={smallButton}
          onClick={() => void attempt(() => api.editSignifier(signifier.id, symbol, meaning))}
        >
          Save
        </button>
      ) : (
        <button
          type="button"
          className={`${smallButton} text-danger`}
          onClick={() => void attempt(() => api.removeSignifier(signifier.id))}
        >
          Remove
        </button>
      )}
    </li>
  );
}

function NewSignifier({ attempt }: { attempt: Attempt }) {
  const [symbol, setSymbol] = useState('');
  const [meaning, setMeaning] = useState('');
  return (
    <li>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(() => api.addSignifier(symbol, meaning)).then((ok) => {
            if (ok) {
              setSymbol('');
              setMeaning('');
            }
          });
        }}
      >
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="$"
          aria-label="new symbol"
          className={`${fieldClass} w-12 flex-none text-center`}
        />
        <input
          value={meaning}
          onChange={(e) => setMeaning(e.target.value)}
          placeholder="What it means"
          aria-label="new meaning"
          className={fieldClass}
        />
        <button type="submit" disabled={!symbol.trim() || !meaning.trim()} className={smallButton}>
          Add
        </button>
      </form>
    </li>
  );
}
