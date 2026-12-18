// Test-only mount hook for the card view E2E tests (TC-090, TC-092, TC-095). main.tsx loads it
// only in `--mode e2e` builds, so production bundles contain neither this module nor the hook.
import { render } from 'preact';
import { CardView, type CardViewCard } from './CardView';

interface MountOptions {
  nightMode?: boolean;
  mobile?: boolean;
  mediaUrls?: Record<string, string>;
  autoplay?: boolean;
  gesture?: boolean;
}

export function installCardViewHook(): void {
  const container = document.createElement('section');
  container.id = 'e2e-cardview';
  container.setAttribute('aria-label', 'Card view test area');
  // Lay the test area out beside the app's fixed navigation (bottom bar or side rail), so card
  // content and screenshots are never covered by it.
  const layout = document.createElement('style');
  layout.textContent = `
#e2e-cardview { padding: 16px; padding-bottom: calc(16px + var(--touch-target, 44px) * 2); }
@media (min-width: 640px) { #e2e-cardview { margin-inline-start: var(--rail-width-compact); padding-bottom: 16px; } }
@media (min-width: 1024px) { #e2e-cardview { margin-inline-start: var(--rail-width); } }
`;
  document.head.append(layout);
  document.body.append(container);
  let mounted: CardViewCard | null = null;
  const events: Array<{ type: string; value: unknown }> = [];

  Object.assign(window, {
    __recallCardView: {
      events,
      mount(card: CardViewCard, options: MountOptions = {}) {
        render(null, container);
        mounted = card;
        const media = options.mediaUrls ?? {};
        render(
          <CardView
            card={card}
            nightMode={options.nightMode ?? false}
            mobile={options.mobile ?? false}
            autoplay={options.autoplay ?? false}
            gesture={options.gesture ?? false}
            mediaUrl={(name) => media[name] ?? `${import.meta.env.BASE_URL}media/${encodeURIComponent(name)}`}
            onTyped={(value) => events.push({ type: 'typed', value })}
            onAudioPlayed={(name) => events.push({ type: 'audioPlayed', value: name })}
            onContentRemoved={(kinds) => events.push({ type: 'contentRemoved', value: kinds })}
          />,
          container,
        );
      },
      unmount() {
        render(null, container);
        mounted = null;
      },
      mountedCard: () => (mounted ? JSON.stringify(mounted) : null),
    },
  });
}
