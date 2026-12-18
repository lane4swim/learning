// App-controlled card audio (FR-060, IOS-05): one audio element, a queue for the sounds of a
// side, play/replay/stop. Playback starts only from a call made inside a user gesture (a tap,
// R, or the reveal/answer that rendered the card); a refused play() ends the queue quietly.

/** The part of HTMLAudioElement the controller uses (tests pass a fake). */
export interface AudioLike {
  src: string;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: 'ended', listener: () => void): void;
}

export interface AudioItem {
  name: string;
  url: string;
}

export interface AudioController {
  /** Plays the items in order, replacing whatever plays now. */
  playAll(items: readonly AudioItem[]): void;
  play(item: AudioItem): void;
  /** Plays the last queue again. */
  replay(): void;
  stop(): void;
  /** Called with the name of each file as it starts (audioPlayed, §9.3). */
  onPlayed(listener: (name: string) => void): () => void;
}

export function createAudioController(create: () => AudioLike = () => new Audio()): AudioController {
  let element: AudioLike | null = null;
  let queue: AudioItem[] = [];
  let last: AudioItem[] = [];
  const listeners = new Set<(name: string) => void>();

  function audio(): AudioLike {
    if (element) return element;
    const created = create();
    created.addEventListener('ended', () => {
      next();
    });
    element = created;
    return created;
  }

  function next(): void {
    const item = queue.shift();
    if (!item) return;
    const target = audio();
    target.src = item.url;
    target.currentTime = 0;
    for (const listener of listeners) listener(item.name);
    target.play().catch(() => {
      // Refused (no gesture on iOS) or the file is missing: stop quietly; the buttons stay.
      queue = [];
    });
  }

  function stop(): void {
    queue = [];
    element?.pause();
  }

  return {
    playAll(items) {
      stop();
      if (!element) audio().pause();
      last = [...items];
      queue = [...items];
      next();
    },
    play(item) {
      this.playAll([item]);
    },
    replay() {
      this.playAll(last);
    },
    stop,
    onPlayed(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

let shared: AudioController | null = null;
/** The app's audio controller (one audio element for all card views). */
export function appAudio(): AudioController {
  shared ??= createAudioController();
  return shared;
}
