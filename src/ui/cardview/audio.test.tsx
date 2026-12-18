// TC-198 (FR-060, IOS-05): app-controlled audio buttons — play on tap; autoplay only inside the
// reveal/answer gesture; without a gesture the play buttons are shown and nothing plays; R replays.
// Plan IU-031.
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { createAudioController, type AudioLike } from './audio';
import { CardView, type CardViewProps } from './CardView';

class FakeAudio implements AudioLike {
  static log: string[] = [];
  src = '';
  currentTime = 0;
  private ended: Array<() => void> = [];
  play(): Promise<void> {
    FakeAudio.log.push(`play ${this.src}`);
    return Promise.resolve();
  }
  pause(): void {
    FakeAudio.log.push('pause');
  }
  addEventListener(_type: 'ended', listener: () => void): void {
    this.ended.push(listener);
  }
  finish(): void {
    for (const listener of this.ended) listener();
  }
}

function setup(props: Partial<CardViewProps> = {}) {
  FakeAudio.log = [];
  const element = new FakeAudio();
  const audio = createAudioController(() => element);
  const played: string[] = [];
  const view = render(
    <CardView
      card={{
        html: 'Hören: [sound:hund.mp3] und [sound:katze mp3.ogg]',
        css: '',
        bodyClasses: ['card', 'card1'],
        audio: ['hund.mp3', 'katze mp3.ogg'],
      }}
      audio={audio}
      mediaUrl={(name) => `/m/${encodeURIComponent(name)}`}
      onAudioPlayed={(name) => played.push(name)}
      {...props}
    />,
  );
  const shadow = view.container.querySelector('.cardview-card')?.shadowRoot;
  if (!shadow) throw new Error('no shadow root');
  const buttons = [...shadow.querySelectorAll<HTMLButtonElement>('button.recall-sound')];
  return { element, buttons, played, shadow, view };
}

afterEach(cleanup);

describe('TC-198 audio buttons', () => {
  it('replaces each [sound:] reference with a labelled play button', () => {
    const { buttons, shadow } = setup();
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Play audio hund.mp3');
    expect(buttons[0]?.type).toBe('button');
    expect(shadow.textContent).not.toContain('[sound:');
  });

  it('plays the file on tap and reports audioPlayed', () => {
    const { buttons, played } = setup();
    fireEvent.click(buttons[1] as HTMLButtonElement);
    expect(FakeAudio.log).toEqual(['pause', 'play /m/katze%20mp3.ogg']);
    expect(played).toEqual(['katze mp3.ogg']);
  });

  it('autoplays all files in order when shown inside the reveal/answer gesture', () => {
    const { element, played } = setup({ autoplay: true, gesture: true });
    expect(FakeAudio.log).toEqual(['pause', 'play /m/hund.mp3']);
    element.finish();
    expect(FakeAudio.log).toEqual(['pause', 'play /m/hund.mp3', 'play /m/katze%20mp3.ogg']);
    element.finish();
    expect(played).toEqual(['hund.mp3', 'katze mp3.ogg']);
  });

  it('does not autoplay without a gesture; the play buttons are shown instead', () => {
    const { buttons } = setup({ autoplay: true, gesture: false });
    expect(FakeAudio.log).toEqual([]);
    expect(buttons).toHaveLength(2);
  });

  it('does not autoplay when the preset turns autoplay off', () => {
    setup({ autoplay: false, gesture: true });
    expect(FakeAudio.log).toEqual([]);
  });

  it('R replays all sounds of the card; not with modifiers and not while typing', () => {
    const { view } = setup();
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(FakeAudio.log).toEqual(['pause', 'play /m/hund.mp3']);
    FakeAudio.log = [];
    fireEvent.keyDown(document.body, { key: 'R', shiftKey: true });
    expect(FakeAudio.log).toEqual(['pause', 'play /m/hund.mp3']);
    FakeAudio.log = [];
    fireEvent.keyDown(document.body, { key: 'r', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'r', metaKey: true });
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: 'r' });
    input.remove();
    expect(FakeAudio.log).toEqual([]);
    view.unmount();
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(FakeAudio.log).toEqual(['pause']);
  });

  it('stops playback when the card view goes away', () => {
    const { view } = setup({ autoplay: true, gesture: true });
    FakeAudio.log = [];
    view.unmount();
    expect(FakeAudio.log).toEqual(['pause']);
  });
});

describe('audio controller', () => {
  it('a new play interrupts the queue', () => {
    FakeAudio.log = [];
    const element = new FakeAudio();
    const audio = createAudioController(() => element);
    audio.playAll([
      { name: 'a', url: '/a' },
      { name: 'b', url: '/b' },
    ]);
    audio.play({ name: 'c', url: '/c' });
    element.finish();
    expect(FakeAudio.log).toEqual(['pause', 'play /a', 'pause', 'play /c']);
  });

  it('a rejected play (no gesture on iOS) ends the queue quietly', async () => {
    const element = new FakeAudio();
    element.play = () => Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
    const audio = createAudioController(() => element);
    audio.playAll([{ name: 'a', url: '/a' }]);
    await Promise.resolve();
    expect(() => {
      audio.replay();
    }).not.toThrow();
  });
});
