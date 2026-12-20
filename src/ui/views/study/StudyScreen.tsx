// SCR-004 review (§10.3; FR-069…FR-077, FR-113, NFR-A11Y-002): top bar with the deck name, counts,
// undo and the review menu; the card view as a region labelled "Card"; the bottom bar with "Show
// answer" or the labelled group of four rating buttons, each with its interval above. The session
// store holds the state; timer ticks render only the countdown (ADR-010 rule 5).
import { useComputed, useSignal, useSignalEffect } from '@preact/signals';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { Counts } from '../../../domain/scheduler/queue';
import type { RenderedCard } from '../../../domain/template/types';
import { RpcContext } from '../../app/RpcContext';
import { CardView } from '../../cardview/CardView';
import { Link } from '../../components/nav/Link';
import { t } from '../../i18n';
import type { RpcClient } from '../../state/rpcClient';
import { routeStore, type RouteTarget } from '../../state/routeStore';
import { createSessionStore, type Rating, type SessionStore } from '../../state/sessionStore';
import { settingsStore } from '../../state/settingsStore';
import { toastStore } from '../../state/toastStore';
import { Congrats } from '../congrats/Congrats';
import { TimeboxNotice } from '../settings/TimeboxNotice';
import { commandFor, type KeyPhase, type StudyCommand } from './keys';
import '../decks/decks.css';
import './study.css';

const RATINGS: ReadonlyArray<{ rating: Rating; key: string }> = [
  { rating: 1, key: 'study.again' },
  { rating: 2, key: 'study.hard' },
  { rating: 3, key: 'study.good' },
  { rating: 4, key: 'study.easy' },
];
const FLAGS = [1, 2, 3, 4, 5, 6, 7] as const;
const UNDO_LABELS = new Set(['study.answer', 'study.bury', 'study.suspend', 'study.flag', 'study.mark']);
/** The loading skeleton appears only when loading takes longer than this (§10.3). */
const SKELETON_DELAY_MS = 150;

function reportError(error: unknown, retry?: () => Promise<void>): void {
  const toasts = toastStore();
  if (!retry) {
    toasts.reportError(error);
    return;
  }
  const id = toasts.push({
    kind: 'error',
    messageKey: 'study.saveFailed',
    action: {
      labelKey: 'study.retry',
      run: async () => {
        toasts.dismiss(id);
        await retry();
      },
    },
  });
}

function infoTarget(cardId: number): RouteTarget {
  return { name: 'browse', query: { q: `cid:${String(cardId)}`, info: '1' } };
}

function SessionCounts({ counts }: { counts: Counts }) {
  return (
    <span class="counts study__counts" role="status" aria-live="polite" aria-label={t('study.countsLabel')}>
      {(['new', 'learn', 'review'] as const).map((kind) => (
        <span
          key={kind}
          class={`count count--${kind}${counts[kind] === 0 ? ' count--zero' : ''}`}
          role="img"
          aria-label={t(`study.count.${kind}`, { count: counts[kind] })}
        >
          {counts[kind]}
        </span>
      ))}
    </span>
  );
}

function formatWait(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "Next card in 3:00", ticking each second; only this component renders on a tick. */
function Countdown({ until }: { until: number }) {
  const now = useSignal(Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      now.value = Date.now();
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [now]);
  return (
    <div class="study__waiting">
      <p>{t('study.waiting')}</p>
      <p class="study__countdown" role="timer" aria-live="off">
        {t('study.nextIn', { time: formatWait(until - now.value) })}
      </p>
    </div>
  );
}

interface MenuProps {
  store: SessionStore;
  card: RenderedCard;
  onEdit: () => void;
}

function ReviewMenu({ store, card, onEdit }: MenuProps) {
  const open = useSignal(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const run = (action: () => unknown): void => {
    open.value = false;
    void action();
  };
  useEffect(() => {
    if (open.value) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    open.value = false;
  };
  const item = (label: string, action: () => unknown, shortcut?: string) => (
    <button
      type="button"
      role="menuitem"
      class="deck-menu__item"
      aria-keyshortcuts={shortcut}
      onClick={() => {
        run(action);
      }}
    >
      {label}
    </button>
  );
  return (
    <div class="deck-menu study__menu">
      <button
        type="button"
        class="icon-button"
        onKeyDown={onKeyDown}
        aria-haspopup="menu"
        aria-expanded={open.value}
        aria-controls="study-menu"
        aria-label={t('study.more')}
        onClick={() => {
          open.value = !open.value;
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open.value && (
        <div
          id="study-menu"
          ref={menuRef}
          class="deck-menu__list study__menu-list"
          role="menu"
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          {item(t('study.edit'), onEdit, 'E')}
          {card.cardId !== null && (
            <Link
              role="menuitem"
              class="deck-menu__item"
              aria-keyshortcuts="I"
              to={infoTarget(card.cardId)}
              onClick={() => {
                open.value = false;
              }}
            >
              {t('study.info')}
            </Link>
          )}
          {item(t('study.buryCard'), () => store.bury('card'), '-')}
          {item(t('study.buryNote'), () => store.bury('note'), '=')}
          {item(t('study.suspendCard'), () => store.suspend('card'), '@')}
          {item(t('study.suspendNote'), () => store.suspend('note'), '!')}
          {item(t('study.mark'), () => store.mark())}
          {FLAGS.map((flag) =>
            item(t(`study.flag.${String(flag)}`), () => store.flag(flag), `Control+${String(flag)}`),
          )}
          {item(t('study.flag.0'), () => store.flag(0))}
        </div>
      )}
    </div>
  );
}

function RatingBar({
  onRate,
  intervals,
}: {
  onRate: (rating: Rating) => void;
  intervals: readonly string[] | undefined;
}) {
  const goodRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    goodRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div class="study__ratings" role="group" aria-label={t('study.rateGroup')}>
      {RATINGS.map(({ rating, key }) => (
        <button
          key={rating}
          {...(rating === 3 ? { ref: goodRef } : {})}
          type="button"
          class={`button study__rating study__rating--${String(rating)}`}
          aria-keyshortcuts={rating === 3 ? `${String(rating)} Space Enter` : String(rating)}
          onClick={() => {
            onRate(rating);
          }}
        >
          <span class="study__rating-label">{t(key)}</span>
          {intervals?.[rating - 1] !== undefined && <span class="study__interval">{intervals[rating - 1]}</span>}
        </button>
      ))}
    </div>
  );
}

export interface StudyScreenProps {
  deckId: number;
}

export function StudyScreen({ deckId }: StudyScreenProps) {
  const rpc = useContext(RpcContext);
  if (!rpc) return null;
  return <Session key={deckId} rpc={rpc} deckId={deckId} />;
}

function Session({ rpc, deckId }: { rpc: RpcClient; deckId: number }) {
  const store = useMemo(() => createSessionStore(rpc, deckId, { reportError }), [rpc, deckId]);
  const deckName = useSignal<string | null>(null);
  const skeleton = useSignal(false);
  /** Audio may start only inside a user gesture (IOS-05): false until the first reveal or answer. */
  const gesture = useRef(false);
  const settings = settingsStore();
  const nightMode = settings.nightMode.value;
  const options = settings.options.value;
  const showAnswerRef = useRef<HTMLButtonElement>(null);
  /** Timebox (FR-122): answers since the timebox started, and when it started. */
  const timebox = useRef({ cards: 0, startedMs: Date.now() });
  const timeboxMessage = useSignal<string | null>(null);

  useEffect(() => {
    void store.start();
    rpc.call<{ name: string }>('decks.overview', { id: deckId }).then(
      (deck) => {
        deckName.value = deck.name;
      },
      () => undefined,
    );
    const timer = setTimeout(() => {
      skeleton.value = true;
    }, SKELETON_DELAY_MS);
    return () => {
      clearTimeout(timer);
      store.dispose();
    };
  }, [store, rpc, deckId, deckName, skeleton]);

  const phaseName = useComputed(() => store.phase.value.name);

  // Keyboard users keep their place: a new front puts the focus on "Show answer" when it was lost.
  useSignalEffect(() => {
    if (phaseName.value !== 'front') return;
    queueMicrotask(() => {
      const active = document.activeElement;
      if (!active || active === document.body) showAnswerRef.current?.focus({ preventScroll: true });
    });
  });

  const rate = (rating: Rating): void => {
    gesture.current = true;
    void store.answer(rating).then(() => {
      const box = timebox.current;
      box.cards += 1;
      const limitMs = (settings.options.value?.timeboxMinutes ?? 0) * 60_000;
      const elapsedMs = Date.now() - box.startedMs;
      if (limitMs <= 0 || elapsedMs < limitMs) return;
      // An inline status line, not a toast: toasts carry no message values (§10.8).
      timeboxMessage.value = t('settings.timeboxReached', {
        cards: box.cards,
        minutes: Math.max(1, Math.round(elapsedMs / 60_000)),
      });
      timebox.current = { cards: 0, startedMs: Date.now() };
    });
  };

  const back = (): void => {
    routeStore().navigate({ name: 'deck', params: { id: String(deckId) } });
  };
  const edit = async (): Promise<void> => {
    try {
      const noteId = await store.noteId();
      if (noteId !== null) routeStore().navigate({ name: 'edit', params: { noteId: String(noteId) } });
    } catch (error) {
      reportError(error);
    }
  };

  const execute = (command: StudyCommand): void => {
    const phase = store.phase.value;
    switch (command.kind) {
      case 'reveal':
        gesture.current = true;
        void store.reveal();
        return;
      case 'rate':
        rate(command.rating);
        return;
      case 'bury':
        void store.bury(command.scope);
        return;
      case 'suspend':
        void store.suspend(command.scope);
        return;
      case 'flag':
        void store.flag(command.flag);
        return;
      case 'edit':
        void edit();
        return;
      case 'info':
        if ((phase.name === 'front' || phase.name === 'back') && phase.card.cardId !== null) {
          routeStore().navigate(infoTarget(phase.card.cardId));
        }
        return;
      case 'undo':
        void store.undo();
        return;
      case 'back':
        back();
        return;
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const name = store.phase.value.name;
      const keyPhase: KeyPhase = name === 'front' || name === 'back' ? name : 'other';
      const command = commandFor(event, keyPhase);
      if (!command) return;
      event.preventDefault();
      execute(command);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  });

  const phase = store.phase.value;
  const counts = store.counts.value;
  const undoLabel = store.undoLabel.value;
  const shown = phase.name === 'back' ? phase.back : phase.name === 'front' ? phase.card : null;
  const card = phase.name === 'front' || phase.name === 'back' ? phase.card : null;

  return (
    <section class="view study" aria-labelledby="view-title">
      <header class="study__bar">
        <h2 id="view-title" class="study__deck">
          {deckName.value ?? <span class="visually-hidden">{t('views.study')}</span>}
        </h2>
        {counts && phase.name !== 'done' && options?.showRemaining !== false && <SessionCounts counts={counts} />}
        <button
          type="button"
          class="icon-button"
          aria-label={
            undoLabel === null
              ? t('study.undo')
              : UNDO_LABELS.has(undoLabel)
                ? t(`study.undo.${undoLabel}`)
                : t('study.undo')
          }
          aria-keyshortcuts="Control+Z Meta+Z"
          disabled={undoLabel === null}
          onClick={() => {
            void store.undo();
          }}
        >
          <span aria-hidden="true">↶</span>
        </button>
        {card && <ReviewMenu store={store} card={card} onEdit={() => void edit()} />}
      </header>

      {timeboxMessage.value !== null && (
        <TimeboxNotice
          message={timeboxMessage.value}
          onClose={() => {
            timeboxMessage.value = null;
          }}
        />
      )}

      {phase.name === 'loading' ? (
        skeleton.value && (
          <div class="study__skeleton" aria-busy="true">
            <span class="visually-hidden">{t('common.loading')}</span>
          </div>
        )
      ) : phase.name === 'error' ? (
        <div class="study__error" role="alert">
          <p>{t('study.loadError')}</p>
          <button
            type="button"
            class="button"
            onClick={() => {
              void store.start();
            }}
          >
            {t('study.retry')}
          </button>
        </div>
      ) : phase.name === 'done' ? (
        <Congrats rpc={rpc} deckId={deckId} />
      ) : phase.name === 'waiting' ? (
        <Countdown until={phase.until} />
      ) : (
        shown && (
          // Tapping the card reveals the answer (§10.3 Touch); keyboard users have Space/Enter and
          // the "Show answer" button, so the region needs no key handler of its own.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
          <div
            class="study__card"
            role="region"
            aria-label={t('study.card')}
            onClick={(event) => {
              if (phase.name !== 'front') return;
              if (
                event
                  .composedPath()
                  .some((node) => node instanceof Element && /^(?:BUTTON|A|INPUT)$/.test(node.tagName))
              ) {
                return;
              }
              gesture.current = true;
              void store.reveal();
            }}
          >
            <CardView
              card={shown}
              nightMode={nightMode}
              autoplay
              gesture={gesture.current}
              onTyped={(value) => {
                gesture.current = true;
                void store.reveal(value);
              }}
            />
          </div>
        )
      )}

      {(phase.name === 'front' || phase.name === 'back') && (
        <footer class="study__answer">
          {phase.name === 'front' ? (
            <button
              ref={showAnswerRef}
              type="button"
              class="button button--primary study__show"
              aria-keyshortcuts="Space Enter"
              onClick={() => {
                gesture.current = true;
                void store.reveal();
              }}
            >
              {t('study.showAnswer')}
            </button>
          ) : (
            <RatingBar
              onRate={rate}
              intervals={
                options?.showIntervals === false ? undefined : (phase.card.nextIntervals ?? phase.back.nextIntervals)
              }
            />
          )}
        </footer>
      )}
    </section>
  );
}
