// Install guidance (FR-128, FR-007, IOS-01, IOS-11): Safari on iOS/iPadOS has no install prompt,
// and it may delete the data of a site that is not installed after 7 days without use. Until the
// app runs from the home screen, this banner explains "Share → Add to Home Screen". Dismissing it
// hides it for the rest of the browser session; it returns on the next visit.
import { useSignal } from '@preact/signals';
import { t } from '../../i18n';
import '../banner/banner.css';

export interface InstallEnv {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** navigator.standalone (Safari only; undefined elsewhere). */
  standalone: boolean | undefined;
  /** matchMedia('(display-mode: standalone)').matches */
  displayModeStandalone: boolean;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
}

const DISMISSED_KEY = 'recall.installBanner.dismissed';
/** Other browsers on iOS identify themselves; FR-128 is about Safari. */
const OTHER_IOS_BROWSERS = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|Brave/;

export function isIosSafari(env: Pick<InstallEnv, 'userAgent' | 'platform' | 'maxTouchPoints'>): boolean {
  const { userAgent, platform, maxTouchPoints } = env;
  const iPhoneOrIPad = /iPhone|iPod|iPad/.test(userAgent);
  // iPadOS Safari asks for desktop sites by default and then reports a Mac with touch.
  const iPadDesktop = platform === 'MacIntel' && maxTouchPoints > 1;
  if (!iPhoneOrIPad && !iPadDesktop) return false;
  return /Safari\//.test(userAgent) && !OTHER_IOS_BROWSERS.test(userAgent);
}

export function shouldShowInstall(env: InstallEnv): boolean {
  if (env.standalone === true || env.displayModeStandalone) return false;
  return isIosSafari(env);
}

function browserEnv(): InstallEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    standalone: nav.standalone,
    displayModeStandalone: typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches,
    storage: sessionStorage,
  };
}

function wasDismissed(storage: InstallEnv['storage']): boolean {
  try {
    return storage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function InstallBanner({ env = browserEnv() }: { env?: InstallEnv }) {
  const hidden = useSignal(!shouldShowInstall(env) || wasDismissed(env.storage));
  if (hidden.value) return null;
  const dismiss = (): void => {
    try {
      env.storage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Storage unavailable: dismiss for this page only.
    }
    hidden.value = true;
  };
  return (
    <section class="banner" aria-labelledby="install-banner-title">
      <div>
        <h2 id="install-banner-title" class="banner__text banner__title">
          {t('about.installTitle')}
        </h2>
        <p class="banner__text">{t('about.installText')}</p>
      </div>
      <button type="button" class="banner__action" onClick={dismiss}>
        {t('about.installDismiss')}
      </button>
    </section>
  );
}
