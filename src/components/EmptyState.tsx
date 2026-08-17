type Props = {
  variant: 'notes' | 'tasks' | 'routines' | 'folders' | 'canvas';
};

const NOTE_LINES = [0.6, 0.85, 0.4, 0.7, 0.55];
const TASK_LINES = [0.6, 0.75, 0.5, 0.65, 0.45];

const VARIANT_LABEL: Record<Props['variant'], string> = {
  notes: 'notebook',
  tasks: 'tasks',
  routines: 'routines',
  folders: 'folders',
  canvas: 'canvas',
};

// Ported from kaori-app's src/components/ui/layout/EmptyState.tsx — an illustrated
// "paper" card (handwritten lines for notes, checkbox rows for tasks/routines — mobile's
// own isNotes check only branches on notes, so routines reuse the task variant) instead
// of plain "no X yet" text. The existing bottom-bar "+ new" button in each list screen
// stays as the create action; mobile's separate wide-labeled FAB for this state isn't
// ported here, which would be a second, inconsistent button style for one screen state.
// `folders` has no mobile reference (mobile has no folders empty-state illustration) —
// reuses the plain-line style since a folder isn't a checkable item like a task/routine.
export function EmptyState({ variant }: Props) {
  // `canvas` joins the plain-line group for the same reason `folders` does — a drawing
  // isn't a checkable item, so the checkbox-row illustration would misdescribe it.
  const useLines = variant === 'notes' || variant === 'folders' || variant === 'canvas';
  const lines = useLines ? NOTE_LINES : TASK_LINES;

  return (
    <div className="flex flex-col items-center px-8 pt-16">
      <div
        className="relative mb-8 overflow-hidden rounded-button border border-line2 bg-paper"
        style={{ width: 220, height: 280, transform: 'rotate(-3deg)', boxShadow: 'var(--shadow-empty)' }}
      >
        {useLines
          ? lines.map((w, i) => (
              <div
                key={i}
                className="absolute h-px bg-line2"
                style={{ top: 24 + i * 34, left: 22, width: `${w * 100}%` }}
              />
            ))
          : lines.map((w, i) => (
              <div key={i} className="absolute flex items-center gap-2.5" style={{ top: 24 + i * 42, left: 22 }}>
                <div className="size-3.5 shrink-0 rounded border-[1.2px] border-line2" />
                <div className="h-px bg-line2" style={{ width: `${w * 100}%` }} />
              </div>
            ))}
        <span
          className="absolute font-kalam font-bold text-amber"
          style={{ bottom: 28, right: 28, fontSize: 28, opacity: 0.35, transform: 'rotate(-8deg)' }}
        >
          —
        </span>
      </div>

      <p className="text-center font-kalam text-[32px] font-bold leading-[38px] text-ink">
        {VARIANT_LABEL[variant]}
      </p>
      <p className="text-center font-kalam text-[32px] font-bold leading-[38px] text-amber">empty</p>
    </div>
  );
}
