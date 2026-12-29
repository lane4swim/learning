// TC-101 (jsdom part): component tests render with @testing-library/preact.
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routeStore } from '../state/routeStore';
import { App } from './App';

describe('TC-101 harness (jsdom project)', () => {
  it('renders the app root', () => {
    render(<App />);
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Rekal');
  });
});

describe('D-78 brand header', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the decorative app mark and interval motif around the name', () => {
    cleanup();
    render(<App />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Rekal' });
    const header = heading.closest('header');
    expect(header?.classList.contains('brand')).toBe(true);
    const mark = header?.querySelector('svg.brand__mark');
    expect(mark?.getAttribute('aria-hidden')).toBe('true');
    expect(mark?.getAttribute('focusable')).toBe('false');
    expect(mark?.querySelectorAll('circle')).toHaveLength(3);
    const motif = header?.querySelector('svg.brand__motif');
    expect(motif?.getAttribute('aria-hidden')).toBe('true');
    expect(header?.querySelectorAll('svg:not([aria-hidden="true"])')).toHaveLength(0);
    expect(heading.textContent).toBe('Rekal');
  });
});

describe('FR-128 install guidance on the deck list (§10.9)', () => {
  const IPHONE_SAFARI =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    history.replaceState(null, '', '/');
    sessionStorage.clear();
  });

  it('shows the banner on the deck list in iOS Safari', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_SAFARI);
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Install the app' })).toBeTruthy();
  });

  it('does not show it on other screens', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_SAFARI);
    routeStore().navigate({ name: 'stats' });
    render(<App />);
    expect(screen.queryByRole('heading', { name: 'Install the app' })).toBeNull();
  });

  it('does not show it outside iOS Safari', () => {
    render(<App />);
    expect(screen.queryByRole('heading', { name: 'Install the app' })).toBeNull();
  });
});
