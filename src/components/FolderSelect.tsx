import type { Folder } from 'kaori-core';

type Props = {
  folders: Folder[];
  value: string | null;
  onChange: (folderId: string | null) => void;
};

// Archived folders are left out, except the one the entry is already in. The options carry
// their own colours because Windows draws the open list itself, on white by default.
export function FolderSelect({ folders, value, onChange }: Props) {
  const options = folders.filter((f) => !f.archived || f.id === value);
  if (options.length === 0) return null;

  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label="folder"
      className="max-w-[160px] truncate rounded-lg border border-line2 bg-transparent px-2 py-1 text-xs leading-4 text-ink2"
    >
      <option value="" className="bg-paper text-ink">
        no folder
      </option>
      {options.map((f) => (
        <option key={f.id} value={f.id} className="bg-paper text-ink">
          {f.name}
        </option>
      ))}
    </select>
  );
}
