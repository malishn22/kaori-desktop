import { openUrl } from '@tauri-apps/plugin-opener';

// A web address in a bullet's text, up to whitespace; trailing punctuation belongs to the
// sentence, not the address.
const URL_RE = /https?:\/\/[^\s<>"]+/g;
const TRAILING = /[.,;:!?)\]}'"]+$/;

/** The address without its scheme and "www.", trimmed to something readable. */
function shortUrl(url: string): string {
  const bare = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return bare.length > 40 ? `${bare.slice(0, 39)}…` : bare;
}

/**
 * A bullet's text with its web addresses shown as links: by the page title the old app saved
 * for them (`links`), else a shortened address. Tapping one opens it in the browser; the
 * rest of the text keeps its own tap (editing).
 */
export function LinkedText({ text, links }: { text: string; links: Record<string, unknown> }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(TRAILING, '');
    const start = m.index;
    if (start > last) parts.push(text.slice(last, start));
    const title = links[url];
    parts.push(
      <a
        key={start}
        href={url}
        title={url}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void openUrl(url);
        }}
        className="text-accent underline decoration-accent/40 underline-offset-2"
      >
        {typeof title === 'string' && title.trim() ? title.trim() : shortUrl(url)}
      </a>,
    );
    last = start + url.length;
  }
  if (last === 0) return <>{text}</>;
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
