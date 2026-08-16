import { FOLDER_COLORS } from '../../constants/folderColors';

type Props = {
  value: string;
  onChange: (color: string) => void;
};

export function FolderColorPicker({ value, onChange }: Props) {
  return (
    <div className="flex flex-wrap gap-2">
      {FOLDER_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          aria-label={color}
          className="size-7 rounded-full"
          style={{
            backgroundColor: color,
            outline: value === color ? '2px solid var(--color-amber)' : 'none',
            outlineOffset: 2,
          }}
        />
      ))}
    </div>
  );
}
