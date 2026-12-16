// TC-121: locale selection, override and ICU formatting in en and de (NFR-L10N-001, D-23).
import { describe, expect, it } from 'vitest';
import { formatMessage } from './format';
import { createI18n, pickLocale } from './index';

describe('TC-121 locale selection', () => {
  it.each([
    [['de-AT'], 'de'],
    [['en-GB'], 'en'],
    [['fr'], 'en'],
    [['fr-FR', 'de-CH'], 'de'],
    [[], 'en'],
  ])('%j → %s', (languages, expected) => {
    expect(pickLocale(languages)).toBe(expected);
  });

  it('override() switches immediately and null returns to the detected locale', () => {
    const i18n = createI18n({ languages: ['en-US'] });
    expect(i18n.t('nav.decks')).toBe('Decks');
    i18n.override('de');
    expect(i18n.locale.value).toBe('de');
    expect(i18n.t('nav.decks')).toBe('Stapel');
    i18n.override(null);
    expect(i18n.locale.value).toBe('en');
  });

  it('falls back to the key for a missing message instead of throwing', () => {
    expect(createI18n({ languages: ['en'] }).t('nav.doesNotExist')).toBe('nav.doesNotExist');
  });
});

describe('TC-121 ICU message format', () => {
  const cards = '{count, plural, =0 {No cards} one {# card} other {# cards}}';

  it('formats plurals in English', () => {
    expect(formatMessage(cards, { count: 0 }, 'en')).toBe('No cards');
    expect(formatMessage(cards, { count: 1 }, 'en')).toBe('1 card');
    expect(formatMessage(cards, { count: 1234 }, 'en')).toBe('1,234 cards');
  });

  it('formats plurals in German with German number formatting', () => {
    const karten = '{count, plural, =0 {Keine Karten} one {# Karte} other {# Karten}}';
    expect(formatMessage(karten, { count: 1 }, 'de')).toBe('1 Karte');
    expect(formatMessage(karten, { count: 1234 }, 'de')).toBe('1.234 Karten');
  });

  it('supports arguments, select, number and quoted literals', () => {
    expect(formatMessage('Hello {name}', { name: 'Ada' }, 'en')).toBe('Hello Ada');
    expect(formatMessage('{g, select, a {Alpha} other {Other}}', { g: 'a' }, 'en')).toBe('Alpha');
    expect(formatMessage('{g, select, a {Alpha} other {Other}}', { g: 'z' }, 'en')).toBe('Other');
    expect(formatMessage('{n, number}', { n: 0.5 }, 'de')).toBe('0,5');
    expect(formatMessage("It''s '{literal}'", {}, 'en')).toBe("It's {literal}");
  });

  it('formats a committed message with plurals in both locales', () => {
    const i18n = createI18n({ languages: ['en'] });
    expect(i18n.t('common.cardsDue', { count: 2 })).toBe('2 cards due');
    i18n.override('de');
    expect(i18n.t('common.cardsDue', { count: 1 })).toBe('1 Karte fällig');
  });
});
