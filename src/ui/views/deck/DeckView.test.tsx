// TC-195 (AC-IU-040-3; SCR-003, FR-032, FR-033): the overview shows the counts, the sanitised
// description, Study now and the options link; empty and nothing-due decks say so.
import { cleanup, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { RecallError } from '../../../shared/errors';
import { parsePath } from '../../state/routeStore';
import { renderWith, scriptedRpc } from '../decks/testing';
import DeckView from './index';

const route = parsePath('/deck/12', '', '/');

function overview(extra: Record<string, unknown> = {}) {
  return {
    id: 12,
    name: 'Languages::German::Verbs',
    desc: '<b>Strong</b> verbs<script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:x">link</a><p style="color:red" onclick="x()">Para</p>',
    dyn: 0,
    presetId: 3,
    hasCards: true,
    counts: { new: 3, learn: 1, review: 5 },
    ...extra,
  };
}

afterEach(cleanup);

describe('TC-195 deck overview (SCR-003)', () => {
  it('shows the name, counts, Study now and the options link', async () => {
    const rpc = scriptedRpc({ 'decks.overview': () => overview() });
    renderWith(rpc, <DeckView route={route} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Verbs' })).toBeTruthy();
    expect(screen.getByText('Languages › German')).toBeTruthy();
    expect(rpc.calls[0]).toEqual({ method: 'decks.overview', params: { id: 12 } });
    expect(screen.getByText('New').nextElementSibling?.textContent).toBe('3');
    expect(screen.getByText('Learning').nextElementSibling?.textContent).toBe('1');
    expect(screen.getByText('To review').nextElementSibling?.textContent).toBe('5');
    expect(screen.getByRole('link', { name: 'Study now' }).getAttribute('href')).toBe('/study/12');
    expect(screen.getByRole('link', { name: 'Deck options' }).getAttribute('href')).toBe('/options/3');
  });

  it('shows the description sanitised: text formatting stays, scripts, handlers and links go', async () => {
    const rpc = scriptedRpc({ 'decks.overview': () => overview() });
    renderWith(rpc, <DeckView route={route} />);
    const desc = await screen.findByTestId('deck-description');
    expect(desc.querySelector('b')?.textContent).toBe('Strong');
    expect(desc.querySelector('p')?.textContent).toBe('Para');
    expect(desc.innerHTML).not.toMatch(/script|onerror|onclick|style=|javascript:|<img|<a/i);
    expect(desc.textContent).toContain('link');
  });

  it('says so when the deck has no cards, with a link to add notes', async () => {
    const rpc = scriptedRpc({
      'decks.overview': () => overview({ hasCards: false, desc: '', counts: { new: 0, learn: 0, review: 0 } }),
    });
    renderWith(rpc, <DeckView route={route} />);
    expect(await screen.findByText('No cards — add notes')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add notes' }).getAttribute('href')).toBe('/add');
    expect(screen.queryByRole('link', { name: 'Study now' })).toBeNull();
    expect(screen.queryByTestId('deck-description')).toBeNull();
  });

  it('says when nothing is due today', async () => {
    const rpc = scriptedRpc({ 'decks.overview': () => overview({ counts: { new: 0, learn: 0, review: 0 } }) });
    renderWith(rpc, <DeckView route={route} />);
    expect(await screen.findByText('Nothing is due in this deck today.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Study now' })).toBeNull();
  });

  it('has no options link for a filtered deck', async () => {
    const rpc = scriptedRpc({ 'decks.overview': () => overview({ dyn: 1, presetId: null }) });
    renderWith(rpc, <DeckView route={route} />);
    await screen.findByRole('link', { name: 'Study now' });
    expect(screen.queryByRole('link', { name: 'Deck options' })).toBeNull();
  });

  it('shows an error for an unknown deck', async () => {
    const rpc = scriptedRpc({
      'decks.overview': () => {
        throw new RecallError('NOT_FOUND', 'gone');
      },
    });
    renderWith(rpc, <DeckView route={parsePath('/deck/999', '', '/')} />);
    expect(await screen.findByText('This deck does not exist.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the decks' }).getAttribute('href')).toBe('/');
  });
});
