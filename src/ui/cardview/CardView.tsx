// Card view (§9.3, FR-059…FR-063, ADR-006 option B): a RenderedCard shown in a shadow root after
// sanitising (BR-054) and CSS scoping (BR-055). App-controlled sound buttons replace [sound:]
// references, the type-answer input replaces the [[type:]] slot. The light-DOM host carries the
// containment (contain: layout paint; isolation: isolate), out of reach of card CSS.
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RenderedCard } from '../../domain/template/types';
import { t } from '../i18n';
import { appAudio, type AudioController, type AudioItem } from './audio';
import { INDICATOR_KINDS, sanitizeCard, type RemovedKind } from './sanitize';
import { scopeCss } from './scopeCss';
import { applyNightDefaults } from './nightDefaults';
import { SHADOW_CSS } from './shadowCss';
import './cardview.css';

export type CardViewCard = Pick<RenderedCard, 'html' | 'css' | 'audio' | 'typeAnswer'> & {
  bodyClasses: readonly string[];
};

export interface CardViewProps {
  card: CardViewCard;
  nightMode?: boolean;
  mobile?: boolean;
  /** URL of a media file; default <base>media/<encoded name> (the service-worker route, FR-061). */
  mediaUrl?: (name: string) => string;
  audio?: AudioController;
  /** The preset's autoplay setting (FR-060). */
  autoplay?: boolean;
  /** True when the card is shown inside the reveal/answer gesture, so audio may start (IOS-05). */
  gesture?: boolean;
  onTyped?(value: string): void;
  onAudioPlayed?(name: string): void;
  onContentRemoved?(kinds: RemovedKind[]): void;
}

const defaultMediaUrl = (name: string) => `${import.meta.env.BASE_URL}media/${encodeURIComponent(name)}`;
const SOUND = /\[sound:([^\]]+)\]/g;
const TYPE_SLOT = /\[\[type:[^\]]*\]\]/g;
/** FR-064: a math delimiter loads the MathJax chunk (IU-038). */
const MATH_DELIMITER = /\\\(|\\\[/;
let views = 0;

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** Text nodes outside style elements, collected first because the walk changes the tree. */
function textNodes(root: Node): Text[] {
  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest('style')) nodes.push(node as Text);
  }
  return nodes;
}

/** Replaces each match of `pattern` in text nodes with the node `make` returns (or nothing). */
function replaceSlots(root: Node, pattern: RegExp, make: (match: RegExpExecArray) => Node | null): void {
  for (const text of textNodes(root)) {
    const value = text.data;
    pattern.lastIndex = 0;
    if (!pattern.test(value)) continue;
    pattern.lastIndex = 0;
    const parts: Node[] = [];
    let last = 0;
    for (let match = pattern.exec(value); match; match = pattern.exec(value)) {
      if (match.index > last) parts.push(text.ownerDocument.createTextNode(value.slice(last, match.index)));
      const node = make(match);
      if (node) parts.push(node);
      last = match.index + match[0].length;
    }
    if (last < value.length) parts.push(text.ownerDocument.createTextNode(value.slice(last)));
    text.replaceWith(...parts);
  }
}

function soundButton(doc: Document, item: AudioItem, onPlay: (item: AudioItem) => void): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'recall-sound';
  button.setAttribute('aria-label', t('cardview.playAudio', { name: item.name }));
  button.textContent = '▶';
  button.addEventListener('click', () => {
    onPlay(item);
  });
  return button;
}

function typeInput(doc: Document, onTyped: (value: string) => void): HTMLInputElement {
  const input = doc.createElement('input');
  input.type = 'text';
  input.className = 'recall-type-answer';
  input.setAttribute('aria-label', t('cardview.typeAnswer'));
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.spellcheck = false;
  // IOS-08: below 16 px iOS zooms the page; inline !important beats any card stylesheet.
  input.style.setProperty('font-size', '16px', 'important');
  input.style.setProperty('zoom', '1', 'important');
  input.addEventListener('keydown', (event) => {
    // §9.3: while the input has focus only Enter reaches the app, as typed(value).
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      onTyped(input.value);
    }
  });
  return input;
}

export function CardView(props: CardViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const id = useRef(0);
  if (id.current === 0) id.current = ++views;
  const removed = useSignal<RemovedKind[]>([]);
  const latest = useRef(props);
  latest.current = props;
  const {
    card,
    nightMode = false,
    mobile = false,
    mediaUrl = defaultMediaUrl,
    autoplay = false,
    gesture = false,
  } = props;
  const audio = props.audio ?? appAudio();

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const shadow = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const doc = element.ownerDocument;
    const fontPrefix = `rc${String(id.current)}-`;

    const scoped = scopeCss(card.css, { mediaUrl, fontPrefix, knownFamilies: [] });
    const content = sanitizeCard(card.html, { mediaUrl, fontPrefix, knownFamilies: scoped.families });
    const kinds = [...new Set([...scoped.removed, ...content.removed])].sort();

    const items: AudioItem[] = card.audio.map((name) => ({ name, url: mediaUrl(name) }));
    const play = (item: AudioItem) => {
      audio.play(item);
    };
    replaceSlots(content.fragment, SOUND, (match) => {
      const name = match[1] ?? '';
      return soundButton(doc, { name, url: mediaUrl(name) }, play);
    });
    let typed = false;
    replaceSlots(content.fragment, TYPE_SLOT, () => {
      if (typed) return null;
      typed = true;
      return typeInput(doc, (value) => latest.current.onTyped?.(value));
    });
    for (const placeholder of content.fragment.querySelectorAll('[data-recall-remote]')) {
      placeholder.setAttribute('role', 'img');
      placeholder.setAttribute('aria-label', t('cardview.remoteImage'));
    }

    const root = doc.createElement('div');
    root.className = [
      'recall-root',
      ...card.bodyClasses,
      ...(nightMode ? ['nightMode', 'night_mode'] : []),
      ...(mobile ? ['mobile'] : []),
    ].join(' ');
    root.append(content.fragment);
    const base = doc.createElement('style');
    base.textContent = SHADOW_CSS;
    const noteCss = doc.createElement('style');
    noteCss.textContent = scoped.css;
    shadow.replaceChildren(base, noteCss, root);
    applyNightDefaults(root, nightMode);
    let current = true;
    if (MATH_DELIMITER.test(root.textContent)) {
      import('./math/mathjax')
        .then(({ typesetMath }) => {
          if (current) typesetMath(root, shadow);
        })
        .catch((error: unknown) => {
          console.error('Math rendering failed', error);
        });
    }

    const faces = [scoped.fontFaces, content.fontFaces].filter((f) => f !== '').join('\n');
    let fonts: HTMLStyleElement | null = null;
    if (faces !== '') {
      fonts = doc.createElement('style');
      fonts.setAttribute('data-recall-card-fonts', fontPrefix);
      fonts.textContent = faces;
      doc.head.append(fonts);
    }

    removed.value = kinds;
    if (kinds.length > 0) latest.current.onContentRemoved?.(kinds);

    const unsubscribe = audio.onPlayed((name) => latest.current.onAudioPlayed?.(name));
    if (autoplay && gesture && items.length > 0) audio.playAll(items);
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.key === 'r' || event.key === 'R') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isTyping(event.target)
      ) {
        if (items.length > 0) audio.playAll(items);
      }
    };
    doc.addEventListener('keydown', onKey);
    return () => {
      current = false;
      doc.removeEventListener('keydown', onKey);
      unsubscribe();
      audio.stop();
      fonts?.remove();
    };
  }, [card, nightMode, mobile, mediaUrl, autoplay, gesture, audio, removed]);

  const showIndicator = removed.value.some((kind) => INDICATOR_KINDS.includes(kind));
  return (
    <div class="cardview">
      {showIndicator && (
        <p role="note" class="cardview-indicator">
          {t('cardview.scriptsDisabled')}
        </p>
      )}
      <div class="cardview-card" ref={host} />
    </div>
  );
}
