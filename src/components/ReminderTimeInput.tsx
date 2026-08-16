type Props = {
  value: string | null; // 'HH:mm' 24h, or null = no reminder
  onChange: (value: string | null) => void;
};

// Simple native <input type="time"> — NOT a port of kaori-app's ReminderPicker.tsx
// scroll-wheel UX, since this is purely inert data-entry right now (nothing schedules
// or fires from it yet; real notification delivery is a separate, deferred phase).
// Shared between Task (reminderAt, combined with its due date) and Routine
// (reminderTime, stored directly as 'HH:mm').
export function ReminderTimeInput({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="time"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="rounded-lg border border-line2 bg-transparent px-3 py-1.5 text-sm text-ink outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs text-ink3 hover:text-ink"
        >
          clear
        </button>
      )}
    </div>
  );
}
