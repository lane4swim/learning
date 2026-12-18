// Keyboard map of SCR-004 (§10.3): Space/Enter reveal, then Good; 1–4 ratings; E edit; - bury card;
// = bury note; @ suspend card; ! suspend note; Ctrl+1…7 flags, with Alt+1…7 as the fallback where
// the browser keeps Ctrl+digit for itself (owner decision 2026-12-18); I card info; Ctrl/Cmd+Z
// undo; Esc back to the overview. R replays audio inside the card view; F5 stays with the browser.
import type { Rating } from '../../state/sessionStore';

export type StudyCommand =
  | { kind: 'reveal' }
  | { kind: 'rate'; rating: Rating }
  | { kind: 'bury'; scope: 'card' | 'note' }
  | { kind: 'suspend'; scope: 'card' | 'note' }
  | { kind: 'flag'; flag: number }
  | { kind: 'edit' }
  | { kind: 'info' }
  | { kind: 'undo' }
  | { kind: 'back' };

/** The part of the session phase the key map depends on. */
export type KeyPhase = 'front' | 'back' | 'other';

type KeyInput = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'> & {
  composedPath?: () => EventTarget[];
  target: EventTarget | null;
};

const TYPING = /^(?:INPUT|TEXTAREA|SELECT)$/;
const ACTIVATES = /^(?:BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/;

function elementsOf(event: KeyInput): Element[] {
  const path = event.composedPath?.() ?? [event.target];
  return path.filter((node): node is Element => node instanceof Element);
}

/** Keys typed into a field (the type-answer input, a menu search) never reach the screen. */
function isTyping(elements: Element[]): boolean {
  return elements.some(
    (element) => TYPING.test(element.tagName) || (element instanceof HTMLElement && element.isContentEditable),
  );
}

/** Space and Enter on a focused control activate that control natively. */
function onControl(elements: Element[]): boolean {
  const first = elements[0];
  return first !== undefined && (ACTIVATES.test(first.tagName) || first.getAttribute('role') === 'menuitem');
}

function digitOf(event: KeyInput): number | null {
  const match = /^(?:Digit|Numpad)(\d)$/.exec(event.code) ?? /^(\d)$/.exec(event.key);
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** The command for a key press, or null when the screen leaves the key alone. */
export function commandFor(event: KeyInput, phase: KeyPhase): StudyCommand | null {
  const elements = elementsOf(event);
  if (isTyping(elements)) return null;
  const card = phase === 'front' || phase === 'back';

  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'z') {
    return { kind: 'undo' };
  }
  // Flags: Ctrl+digit, or Alt+digit (by key position, since Alt changes the character on macOS).
  // Ctrl+Alt is AltGr on Windows and types characters, so it is not a flag chord.
  if (!event.metaKey && event.ctrlKey !== event.altKey) {
    const digit = digitOf(event);
    if (digit !== null && digit >= 1 && digit <= 7 && card) return { kind: 'flag', flag: digit };
    return null;
  }
  if (event.metaKey) return null;

  switch (event.key) {
    case 'Escape':
      return { kind: 'back' };
    case ' ':
    case 'Enter':
      if (onControl(elements) || event.repeat) return null;
      if (phase === 'front') return { kind: 'reveal' };
      if (phase === 'back') return { kind: 'rate', rating: 3 };
      return null;
    case '-':
      return card ? { kind: 'bury', scope: 'card' } : null;
    case '=':
      return card ? { kind: 'bury', scope: 'note' } : null;
    case '@':
      return card ? { kind: 'suspend', scope: 'card' } : null;
    case '!':
      return card ? { kind: 'suspend', scope: 'note' } : null;
    case 'e':
    case 'E':
      return card ? { kind: 'edit' } : null;
    case 'i':
    case 'I':
      return card ? { kind: 'info' } : null;
    default:
      break;
  }
  if (phase === 'back' && !event.repeat && /^[1-4]$/.test(event.key)) {
    return { kind: 'rate', rating: Number(event.key) as Rating };
  }
  return null;
}
