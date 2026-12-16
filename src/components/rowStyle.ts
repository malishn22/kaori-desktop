/** The background of a list row, with a bar at the left of the one that is open. */
export function rowStyle(selected: boolean): string {
  return selected ? 'bg-paper shadow-[inset_2px_0_0_var(--color-amber)]' : 'hover:bg-paper';
}
