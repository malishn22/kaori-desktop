import { useState } from 'react';
import type { SyncStatus } from 'kaori-core';
import { describeSync, normalizeServerUrl } from 'kaori-core';
import type { useSync } from '../../hooks/useSync';

export type SyncProps = ReturnType<typeof useSync>;

const FIELD =
  'w-full rounded-lg border border-line2 bg-transparent px-3 py-1.5 text-sm text-ink outline-none placeholder:text-ink4 focus:border-amber/50';

export function SyncSettings({ connection, status, connect, disconnect, syncNow }: SyncProps) {
  if (!connection) return null;
  return connection.connected ? (
    <Connected url={connection.url} status={status} syncNow={syncNow} disconnect={disconnect} />
  ) : (
    <ConnectForm initialUrl={connection.url} connect={connect} />
  );
}

function Connected({
  url,
  status,
  syncNow,
  disconnect,
}: {
  url: string;
  status: SyncStatus | null;
  syncNow: () => void;
  disconnect: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0">
        <p className="text-sm text-ink">{describeSync(status, Date.now())}</p>
        <p className="truncate text-xs text-ink4">{url}</p>
      </div>
      <div className="flex shrink-0 gap-4 text-sm text-ink3">
        <button
          type="button"
          onClick={syncNow}
          disabled={status?.phase === 'syncing'}
          className="hover:text-ink disabled:opacity-40"
        >
          sync now
        </button>
        <button type="button" onClick={disconnect} className="hover:text-ink">
          disconnect
        </button>
      </div>
    </div>
  );
}

function ConnectForm({ initialUrl, connect }: { initialUrl: string; connect: SyncProps['connect'] }) {
  const [url, setUrl] = useState(initialUrl);
  const [token, setToken] = useState('');
  const address = normalizeServerUrl(url);
  const ready = address !== null && token.trim() !== '';

  return (
    <form
      className="flex flex-col gap-2.5 px-4 py-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) connect(address, token.trim());
      }}
    >
      <p className="text-sm text-ink">not connected</p>
      <p className="text-xs text-ink4">
        Connect to your Kaori server to keep your devices in step. What is on this computer is added to what is
        on the others.
      </p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="server address" className={FIELD} />
      <input
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="token"
        aria-label="token"
        autoComplete="off"
        className={FIELD}
      />
      <button
        type="submit"
        disabled={!ready}
        className="self-end text-sm text-amber hover:opacity-80 disabled:opacity-40"
      >
        connect
      </button>
    </form>
  );
}
