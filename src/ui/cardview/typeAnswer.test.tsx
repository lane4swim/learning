// TC-200 (FR-059, IOS-08, §9.3): the type-answer input — font-size ≥ 16 px even against card
// CSS, Enter emits typed(value), and while it has focus no other key reaches the app. Plan IU-031.
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { CardView } from './CardView';

afterEach(cleanup);

function setup(html = 'Capital of France? [[type:Back]]', css = '') {
  const typed: string[] = [];
  const appKeys: string[] = [];
  const onAppKey = (event: KeyboardEvent) => appKeys.push(event.key);
  document.addEventListener('keydown', onAppKey);
  const view = render(
    <CardView
      card={{ html, css, bodyClasses: ['card', 'card1'], audio: [], typeAnswer: {} }}
      onTyped={(value) => typed.push(value)}
    />,
  );
  const shadow = view.container.querySelector('.cardview-card')?.shadowRoot;
  const input = shadow?.querySelector<HTMLInputElement>('input.recall-type-answer');
  if (!input) throw new Error('no input');
  return {
    input,
    typed,
    appKeys,
    done: () => {
      document.removeEventListener('keydown', onAppKey);
    },
  };
}

describe('TC-200 type-answer input', () => {
  it('replaces the [[type:…]] slot with a labelled text input', () => {
    const { input, done } = setup();
    expect(input.type).toBe('text');
    expect(input.getAttribute('aria-label')).toBe('Type your answer');
    expect(input.getAttribute('autocapitalize')).toBe('off');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.spellcheck).toBe(false);
    expect(input.getRootNode()).not.toBe(document);
    expect(input.parentElement?.textContent).not.toContain('[[type:');
    done();
  });

  it('has a font size of at least 16 px, even when card CSS shrinks inputs', () => {
    const { input, done } = setup('[[type:Back]]', 'input { font-size: 10px !important } .card input { zoom: 0.5 }');
    expect(input.style.getPropertyValue('font-size')).toBe('16px');
    expect(input.style.getPropertyPriority('font-size')).toBe('important');
    expect(Number.parseFloat(getComputedStyle(input).fontSize)).toBeGreaterThanOrEqual(16);
    done();
  });

  it('Enter emits typed(value)', () => {
    const { input, typed, done } = setup();
    fireEvent.input(input, { target: { value: 'Paris' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(typed).toEqual(['Paris']);
    done();
  });

  it('while focused only Enter is handled: other keys do not reach the app', () => {
    const { input, appKeys, typed, done } = setup();
    for (const key of ['1', ' ', 'r', 'z', 'Escape', 'Enter']) fireEvent.keyDown(input, { key });
    expect(appKeys).toEqual([]);
    expect(typed).toEqual(['']);
    done();
  });

  it('only the first slot becomes an input', () => {
    const { input, done } = setup('[[type:Back]] and [[type:Front]]');
    expect((input.getRootNode() as ShadowRoot).querySelectorAll('input')).toHaveLength(1);
    done();
  });
});
