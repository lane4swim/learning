// File picker and drop zone (FR-024, FR-131, IOS-03/04). On iOS the input has no accept filter:
// WebKit greys out custom extensions such as .recall when accept lists them; the worker checks the
// file type after selection. Elsewhere the picker lists the four import extensions, and dropped
// files must have one of them.
import { useSignal } from '@preact/signals';
import { t } from '../../i18n';
import { IMPORT_EXTENSIONS } from '../../state/importStore';

export interface Device {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

/** Any browser on iPhone, iPod or iPad, including iPadOS in desktop mode (a Mac with touch). */
export function isIosDevice({ userAgent, platform, maxTouchPoints }: Device): boolean {
  return /iPhone|iPod|iPad/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

export function acceptFor(device: Device): string | undefined {
  return isIosDevice(device) ? undefined : IMPORT_EXTENSIONS.join(',');
}

interface FilePickerProps {
  device: Device;
  intro: string;
  busy: boolean;
  onFile: (file: File, via: 'picker' | 'drop') => void;
}

export function FilePicker({ device, intro, busy, onFile }: FilePickerProps) {
  const active = useSignal(false);
  const accept = acceptFor(device);
  return (
    <section
      class={`import-drop${active.value ? ' import-drop--active' : ''}`}
      aria-label={t('import.dropHere')}
      onDragOver={(event) => {
        event.preventDefault();
        active.value = true;
      }}
      onDragLeave={() => {
        active.value = false;
      }}
      onDrop={(event) => {
        event.preventDefault();
        active.value = false;
        const file = event.dataTransfer?.files[0];
        if (file && !busy) onFile(file, 'drop');
      }}
    >
      <p class="import-drop__intro">{intro}</p>
      <input
        id="import-file"
        class="visually-hidden import-file"
        type="file"
        disabled={busy}
        {...(accept === undefined ? {} : { accept })}
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (file) onFile(file, 'picker');
          input.value = '';
        }}
      />
      <label for="import-file" class={`button button--primary button--large${busy ? ' import-file--busy' : ''}`}>
        {t('import.choose')}
      </label>
      <p class="import-hint">{busy ? t('import.reading') : t('import.dropHint')}</p>
    </section>
  );
}
