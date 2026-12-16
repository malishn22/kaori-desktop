import { save } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { buildExportPayload } from 'kaori-core';
import type { Folder, Note, Task, Routine, Profile } from 'kaori-core';

// Desktop equivalent of kaori-app's Share.share({ message: ... }) — there's no
// mobile-style share sheet on macOS for this, so the natural analog is a native
// save-file dialog writing the JSON straight to disk. Returns false if the user
// cancels the dialog (no file written), true once the write succeeds.
export async function exportData(data: {
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  routines: Routine[];
  profile: Profile;
}): Promise<boolean> {
  const json = JSON.stringify(buildExportPayload(data), null, 2);
  const date = new Date().toISOString().slice(0, 10);
  const path = await save({
    defaultPath: `kaori-export-${date}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (!path) return false;
  await invoke('write_export_file', { path, contents: json });
  return true;
}
