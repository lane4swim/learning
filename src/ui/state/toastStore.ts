// Toasts (§9.5, §7.13): short notices with an optional action. reportError maps error codes to
// messages; INTERNAL gets a "copy diagnostics" action that copies no collection data.
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { toRecallError } from '../../shared/errors';

export type ToastKind = 'info' | 'error';

export interface ToastAction {
  /** i18n key of the button label. */
  labelKey: string;
  run(): void | Promise<void>;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  /** i18n key of the message. */
  messageKey: string;
  action?: ToastAction;
}

export interface Environment {
  app: string;
  commit: string;
  userAgent: string;
}

export interface ToastStoreOptions {
  copy?: (text: string) => Promise<void>;
  environment?: () => Environment;
}

export interface ToastStore {
  readonly toasts: ReadonlySignal<readonly Toast[]>;
  /** Shows a toast; without an action it disappears after timeoutMs. Returns its id. */
  push(toast: Omit<Toast, 'id'>, options?: { timeoutMs?: number }): number;
  dismiss(id: number): void;
  /** Shows the §9.5 toast for an error; CANCELLED shows nothing. */
  reportError(error: unknown): void;
}

export const TOAST_TIMEOUT_MS = 6000;

function defaultEnvironment(): Environment {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="build-commit"]');
  return { app: 'Recall', commit: meta?.content ?? 'dev', userAgent: navigator.userAgent };
}

function defaultCopy(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function createToastStore({
  copy = defaultCopy,
  environment = defaultEnvironment,
}: ToastStoreOptions = {}): ToastStore {
  const toasts = signal<readonly Toast[]>([]);
  let counter = 0;

  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function push(toast: Omit<Toast, 'id'>, { timeoutMs = TOAST_TIMEOUT_MS }: { timeoutMs?: number } = {}): number {
    counter += 1;
    const id = counter;
    toasts.value = [...toasts.value, { ...toast, id }];
    if (!toast.action) {
      setTimeout(() => {
        dismiss(id);
      }, timeoutMs);
    }
    return id;
  }

  return {
    toasts: computed(() => toasts.value),
    push,
    dismiss,
    reportError(error) {
      const recall = toRecallError(error);
      if (recall.code === 'CANCELLED') return;
      const messageKey = `app.error.${recall.code}`;
      if (recall.code !== 'INTERNAL') {
        push({ kind: 'error', messageKey });
        return;
      }
      // Diagnostics: app, build, error code and message, browser. Never details (they may hold
      // field names or values), deck names, file names or field text.
      const { app, commit, userAgent } = environment();
      const text = [`${app} ${commit}`, `${recall.code}: ${recall.message}`, userAgent].join('\n');
      const id = push({
        kind: 'error',
        messageKey,
        action: {
          labelKey: 'app.copyDiagnostics',
          run: async () => {
            await copy(text);
            dismiss(id);
          },
        },
      });
    },
  };
}

let shared: ToastStore | undefined;
/** The app's toast store (created on first use). */
export function toastStore(): ToastStore {
  shared ??= createToastStore();
  return shared;
}
