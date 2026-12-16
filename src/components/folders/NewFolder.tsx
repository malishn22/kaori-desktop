import { useState } from 'react';
import { CheckIcon, ChevronIcon, FolderIcon } from '../../assets/icons';
import { FOLDER_COLORS } from '../../constants/folderColors';
import { shortcutLabel, useShortcuts } from '../../hooks/useShortcuts';
import { BarButton } from '../BarButton';
import { FolderColorPicker } from './FolderColorPicker';

type Props = {
  onBack: () => void;
  onCreate: (name: string, color: string) => void;
};

export function NewFolder({ onBack, onCreate }: Props) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(FOLDER_COLORS[0]);
  const create = () => {
    if (name.trim()) onCreate(name.trim(), color);
  };
  useShortcuts({ 'mod+s': create, 'mod+enter': create, escape: onBack });

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex h-[70px] shrink-0 items-center border-b border-line px-6">
        <button
          onClick={onBack}
          aria-label="back"
          title="back (Esc)"
          className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
      </header>

      <form
        className="flex-1 overflow-y-auto px-6 py-5"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <div className="mb-5 flex items-center gap-3">
          <span className="shrink-0" style={{ color }}>
            <FolderIcon size={20} className="stroke-2" />
          </span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="folder name"
            className="flex-1 bg-transparent text-lg font-medium text-ink outline-none placeholder:text-ink4"
          />
        </div>
        <p className="mb-2 text-xs uppercase tracking-wide text-ink4">color</p>
        <FolderColorPicker value={color} onChange={setColor} />
      </form>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton
          onClick={create}
          icon={<CheckIcon size={22} />}
          disabled={!name.trim()}
          label="create folder"
          title={`create folder (${shortcutLabel('S')})`}
        />
      </div>
    </div>
  );
}
