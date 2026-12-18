// Card view contract (§9.3, FR-062, FR-063, BR-054, BR-055): shadow root, root classes, scoped
// CSS, the "scripts disabled" indicator, contentRemoved, @font-face hoisting. Plan IU-031.
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { RemovedKind } from './sanitize';
import { CardView, type CardViewCard } from './CardView';

afterEach(cleanup);

const card = (extra: Partial<CardViewCard> = {}): CardViewCard => ({
  html: '<div class="front">Hund</div>',
  css: '.card { font-size: 20px } body.nightMode { color: white }',
  bodyClasses: ['card', 'card2'],
  audio: [],
  ...extra,
});

function shadowOf(container: Element): ShadowRoot {
  const shadow = container.querySelector('.cardview-card')?.shadowRoot;
  if (!shadow) throw new Error('no shadow root');
  return shadow;
}

describe('card view (§9.3)', () => {
  it('attaches the content to a shadow root under a root with the Anki classes', () => {
    const { container } = render(<CardView card={card()} nightMode mobile />);
    const shadow = shadowOf(container);
    const root = shadow.querySelector('.recall-root');
    expect(root?.className.split(' ')).toEqual(['recall-root', 'card', 'card2', 'nightMode', 'night_mode', 'mobile']);
    expect(root?.querySelector('.front')?.textContent).toBe('Hund');
    expect(container.querySelector('.front')).toBeNull(); // nothing leaks into the light DOM
  });

  it('without night mode and mobile only the card classes are set', () => {
    const { container } = render(<CardView card={card()} />);
    expect(shadowOf(container).querySelector('.recall-root')?.className).toBe('recall-root card card2');
  });

  it('attaches the scoped note type CSS inside the shadow root only', () => {
    const { container } = render(<CardView card={card()} />);
    const styles = [...shadowOf(container).querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(styles).toContain('.recall-root.nightMode');
    expect(styles).toContain('.card { font-size: 20px }');
    expect([...document.querySelectorAll('style')].some((s) => s.textContent.includes('font-size: 20px'))).toBe(false);
  });

  it('the host element is the containment boundary', () => {
    const { container } = render(<CardView card={card()} />);
    expect(container.querySelector('.cardview-card')?.classList.contains('cardview-card')).toBe(true);
  });

  it('shows the indicator and reports contentRemoved when active content was removed', () => {
    const removed: RemovedKind[][] = [];
    render(
      <CardView
        card={card({ html: '<b onclick="x()">t</b><script>alert(1)</script>' })}
        onContentRemoved={(kinds) => removed.push(kinds)}
      />,
    );
    expect(screen.getByRole('note').textContent).toBe('Scripts in this card are disabled.');
    expect(removed).toEqual([['eventHandler', 'script']]);
  });

  it('reports remote content but shows placeholders instead of the indicator', () => {
    const removed: RemovedKind[][] = [];
    const { container } = render(
      <CardView
        card={card({ html: '<img src="https://tracker.example/p.gif">' })}
        onContentRemoved={(kinds) => removed.push(kinds)}
      />,
    );
    expect(screen.queryByRole('note')).toBeNull();
    expect(removed).toEqual([['remoteUrl']]);
    const placeholder = shadowOf(container).querySelector('[data-recall-remote]');
    expect(placeholder?.getAttribute('role')).toBe('img');
    expect(placeholder?.getAttribute('aria-label')).toBe('Remote image not loaded');
  });

  it('reports nothing for a clean card', () => {
    const removed: RemovedKind[][] = [];
    render(<CardView card={card()} onContentRemoved={(kinds) => removed.push(kinds)} />);
    expect(removed).toEqual([]);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('hoists @font-face to a document stylesheet and removes it with the card', () => {
    const fonts = () =>
      [...document.head.querySelectorAll('style[data-recall-card-fonts]')].map((s) => s.textContent).join('');
    const view = render(
      <CardView
        card={card({ css: '@font-face { font-family: Hand; src: url(hand.woff2) } .card { font-family: Hand }' })}
      />,
    );
    expect(fonts()).toMatch(/@font-face \{ font-family: "rc\d+-Hand"; src: url\("\/[^"]*media\/hand\.woff2"\) \}/);
    const styles = [...shadowOf(view.container).querySelectorAll('style')].map((s) => s.textContent).join('');
    expect(styles).toMatch(/font-family: "rc\d+-Hand"/);
    view.unmount();
    expect(fonts()).toBe('');
  });

  it('replaces the content when the card changes, and never modifies the card it was given', () => {
    const first = card({ html: '<b onclick="x()">one</b>' });
    const frozen = Object.freeze({ ...first });
    const view = render(<CardView card={frozen} />);
    expect(frozen.html).toBe('<b onclick="x()">one</b>');
    view.rerender(<CardView card={card({ html: '<i>two</i>' })} />);
    const shadow = shadowOf(view.container);
    expect(shadow.querySelector('.recall-root')?.textContent).toBe('two');
    expect(shadow.querySelectorAll('.recall-root')).toHaveLength(1);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('uses <base>media/ for media by default', () => {
    const { container } = render(<CardView card={card({ html: '<img src="cat.jpg">' })} />);
    expect(shadowOf(container).querySelector('img')?.getAttribute('src')).toBe('/media/cat.jpg');
  });
});
