// TC-208: install guidance for Safari on iOS/iPadOS while not standalone (FR-128, IOS-01, IOS-11);
// dismissible; never in standalone mode or on other platforms. Plan IU-032.
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { InstallBanner, isIosSafari, type InstallEnv } from './InstallBanner';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadSafari:
    'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  iphoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
};

function env(userAgent: string, overrides: Partial<InstallEnv> = {}): InstallEnv {
  const store = new Map<string, string>();
  return {
    userAgent,
    platform: userAgent.includes('Macintosh') ? 'MacIntel' : userAgent.includes('iPhone') ? 'iPhone' : 'Linux',
    maxTouchPoints: 0,
    standalone: false,
    displayModeStandalone: false,
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        store.set(key, value);
      },
    },
    ...overrides,
  };
}

afterEach(cleanup);

describe('TC-208 isIosSafari', () => {
  it.each([
    ['iPhone Safari', env(UA.iphoneSafari), true],
    ['iPad Safari', env(UA.ipadSafari, { platform: 'iPad', maxTouchPoints: 5 }), true],
    ['iPadOS Safari in desktop mode (MacIntel with touch)', env(UA.ipadDesktopMode, { maxTouchPoints: 5 }), true],
    ['Chrome on iPhone', env(UA.iphoneChrome), false],
    ['Firefox on iPhone', env(UA.iphoneFirefox), false],
    ['Safari on a Mac (no touch)', env(UA.macSafari), false],
    ['Chrome on Android', env(UA.androidChrome), false],
    ['Chrome on the desktop', env(UA.desktopChrome), false],
  ])('%s → %s', (_name, e, expected) => {
    expect(isIosSafari(e)).toBe(expected);
  });
});

describe('TC-208 InstallBanner', () => {
  it('is shown in iOS Safari when not standalone and explains Share → Add to Home Screen', () => {
    render(<InstallBanner env={env(UA.iphoneSafari)} />);
    const banner = screen.getByRole('region', { name: 'Install the app' });
    expect(banner.textContent).toContain('Add to Home Screen');
    expect(banner.textContent).toContain('Share');
    // Why it matters (IOS-01): data of a site that is not installed may be deleted.
    expect(banner.textContent).toMatch(/7 days/);
  });

  it('can be dismissed, and stays dismissed in this session', () => {
    const e = env(UA.iphoneSafari);
    render(<InstallBanner env={e} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('region', { name: 'Install the app' })).toBeNull();
    cleanup();
    render(<InstallBanner env={e} />);
    expect(screen.queryByRole('region', { name: 'Install the app' })).toBeNull();
  });

  it('is not shown when running standalone (navigator.standalone or display-mode)', () => {
    render(<InstallBanner env={env(UA.iphoneSafari, { standalone: true })} />);
    expect(screen.queryByRole('region')).toBeNull();
    cleanup();
    render(<InstallBanner env={env(UA.iphoneSafari, { standalone: undefined, displayModeStandalone: true })} />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it.each([UA.androidChrome, UA.desktopChrome, UA.macSafari, UA.iphoneChrome])(
    'is not shown on other platforms (%s)',
    (ua) => {
      render(<InstallBanner env={env(ua)} />);
      expect(screen.queryByRole('region')).toBeNull();
    },
  );

  it('the dismiss button is a full touch target and the text is in German too', async () => {
    const { i18n } = await import('../../i18n');
    i18n().override('de');
    try {
      render(<InstallBanner env={env(UA.iphoneSafari)} />);
      expect(screen.getByRole('region', { name: 'App installieren' }).textContent).toContain('Zum Home-Bildschirm');
      expect(screen.getByRole('button', { name: 'Schließen' }).className).toContain('banner__action');
    } finally {
      i18n().override(null);
    }
  });
});
