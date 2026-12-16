// TC-101 (jsdom part): component tests render with @testing-library/preact.
import { render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('TC-101 harness (jsdom project)', () => {
  it('renders the app root', () => {
    render(<App />);
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Recall');
  });
});
