// File delivery (FR-130, IOS-03): the File System Access save picker where available, else the
// Web Share API with the file where canShare({files}) allows it (the iOS share sheet: "Save to
// Files", AirDrop, …), else an <a download> link. The environment is injectable for tests.
import { isBackupFileName } from '../../domain/backup/format';

export type DeliveryPath = 'picker' | 'share' | 'download';
export type DeliveryOutcome = DeliveryPath | 'cancelled';

interface WritableLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface SavePickerOptions {
  suggestedName: string;
  types: Array<{ description: string; accept: Record<string, string[]> }>;
}

export interface DeliveryEnv {
  showSaveFilePicker?: (options: SavePickerOptions) => Promise<{ createWritable(): Promise<WritableLike> }>;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  document: Document;
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  click(anchor: HTMLAnchorElement): void;
}

/** How long the object URL of a download link stays valid (the browser has started reading by then). */
const REVOKE_AFTER_MS = 60_000;

export function browserEnv(): DeliveryEnv {
  const picker = (window as { showSaveFilePicker?: DeliveryEnv['showSaveFilePicker'] }).showSaveFilePicker;
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return {
    ...(typeof picker === 'function' ? { showSaveFilePicker: picker.bind(window) } : {}),
    ...(typeof nav?.share === 'function' ? { share: nav.share.bind(nav) } : {}),
    ...(typeof nav?.canShare === 'function' ? { canShare: nav.canShare.bind(nav) } : {}),
    document,
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => {
      URL.revokeObjectURL(url);
    },
    click: (anchor) => {
      anchor.click();
    },
  };
}

function isNamed(error: unknown, ...names: string[]): boolean {
  return typeof error === 'object' && error !== null && names.includes((error as { name?: unknown }).name as string);
}

/**
 * True when the browser refused the picker or the share sheet because the user gesture had
 * expired (a long export ran in between): the user can try again with a fresh tap.
 */
export function isActivationError(error: unknown): boolean {
  return isNamed(error, 'NotAllowedError', 'SecurityError');
}

function pickerTypes(blob: Blob, fileName: string): SavePickerOptions['types'] {
  const extension = /\.[^.]+$/.exec(fileName)?.[0] ?? '.txt';
  // A new backup is .rekal; an older one stored on the device keeps its .recall name (D-74).
  if (isBackupFileName(fileName)) return [{ description: 'Rekal backup', accept: { 'application/zip': [extension] } }];
  const mime = blob.type.split(';')[0] || 'text/plain';
  return [{ description: 'Text', accept: { [mime]: [extension] } }];
}

/**
 * Hands `blob` to the user as `fileName`. Resolves with the path taken, or 'cancelled' when the
 * user closed the picker or the share sheet; other errors (including activation errors) reject.
 */
export async function deliver(blob: Blob, fileName: string, env: DeliveryEnv = browserEnv()): Promise<DeliveryOutcome> {
  try {
    if (env.showSaveFilePicker) {
      const handle = await env.showSaveFilePicker({ suggestedName: fileName, types: pickerTypes(blob, fileName) });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'picker';
    }
    if (env.share && env.canShare) {
      const files = [new File([blob], fileName, { type: blob.type })];
      if (env.canShare({ files })) {
        await env.share({ files });
        return 'share';
      }
    }
  } catch (error) {
    if (isNamed(error, 'AbortError')) return 'cancelled';
    throw error;
  }
  const url = env.createObjectURL(blob);
  const anchor = env.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.hidden = true;
  env.document.body.append(anchor);
  env.click(anchor);
  anchor.remove();
  setTimeout(() => {
    env.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
  return 'download';
}
