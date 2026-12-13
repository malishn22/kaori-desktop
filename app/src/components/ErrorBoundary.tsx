import { Component } from 'react';

/**
 * The last resort when rendering crashes: React removes the whole UI, which would leave a blank
 * screen. Say what happened and offer a reload; what was logged is safe in the core.
 */
export class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: string | null }
> {
  state = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) };
  }

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
        style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
      >
        <h1 className="text-[17px] text-ink">Something went wrong</h1>
        <p className="text-[13px] text-ink3">Everything you logged is saved. Reload to carry on.</p>
        <p className="max-w-full break-words text-[12px] text-ink4">{this.state.error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-accent px-5 py-2.5 text-[14px] text-on-accent active:opacity-80"
        >
          Reload
        </button>
      </div>
    );
  }
}
