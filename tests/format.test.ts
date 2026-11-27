import { describe, expect, it } from 'vitest';
import {
  formatArea,
  formatMeters,
  formatMoney,
  formatPhone,
  l10n,
  normalizePhone,
  parseDecimal,
  pluralRu,
  qtyLabel,
  toISODate,
} from '../src/shared/format';

const NBSP = ' ';

describe('formatMoney', () => {
  it('groups thousands with no-break spaces and appends the currency', () => {
    expect(formatMoney(12400)).toBe(`12${NBSP}400${NBSP}₸`);
    expect(formatMoney(1234567)).toBe(`1${NBSP}234${NBSP}567${NBSP}₸`);
    expect(formatMoney(999)).toBe(`999${NBSP}₸`);
    expect(formatMoney(0)).toBe(`0${NBSP}₸`);
  });

  it('writes negative amounts with a minus sign', () => {
    expect(formatMoney(-1500)).toBe(`−1${NBSP}500${NBSP}₸`);
  });
});

describe('sizes', () => {
  it('formats area with a decimal comma and trims zeros', () => {
    expect(formatArea(3.83)).toBe(`3,83${NBSP}м²`);
    expect(formatArea(12.5)).toBe(`12,5${NBSP}м²`);
    expect(formatArea(6)).toBe(`6${NBSP}м²`);
  });

  it('formats metres the same way', () => {
    expect(formatMeters(2.5)).toBe(`2,5${NBSP}м`);
    expect(formatMeters(3)).toBe(`3${NBSP}м`);
  });
});

describe('parseDecimal', () => {
  it('accepts a comma or a dot as the decimal separator', () => {
    expect(parseDecimal('2,5')).toBe(2.5);
    expect(parseDecimal('2.55')).toBe(2.55);
    expect(parseDecimal(' 3 ')).toBe(3);
    expect(parseDecimal('3,')).toBe(3);
    expect(parseDecimal(',5')).toBe(0.5);
  });

  it('returns null for anything that is not a positive decimal', () => {
    for (const s of ['', ' ', 'abc', '1,2,3', '-1', '2..5', '1e3']) expect(parseDecimal(s)).toBeNull();
  });
});

describe('phones', () => {
  it('normalizes Kazakhstan phone spellings to 11 digits starting with 7', () => {
    for (const s of ['8 701 123 45 67', '+7 (701) 123-45-67', '7011234567', '77011234567', '8-701-123-4567']) {
      expect(normalizePhone(s)).toBe('77011234567');
    }
  });

  it('rejects numbers that are too short, too long or foreign', () => {
    for (const s of ['123', '', '+1 202 555 0100', '8 701 123 45 678', '+44 20 7946 0958']) expect(normalizePhone(s)).toBeNull();
  });

  it('formats stored digits for reading', () => {
    expect(formatPhone('77011234567')).toBe('+7 701 123 45 67');
  });
});

describe('words', () => {
  it('picks the Russian plural form by the last digits', () => {
    const forms: [string, string, string] = ['место', 'места', 'мест'];
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111, 0].map((n) => pluralRu(n, forms))).toEqual([
      'место', 'места', 'мест', 'мест', 'мест', 'место', 'места', 'мест', 'мест', 'мест',
    ]);
  });

  it('labels quantities by unit in both languages', () => {
    expect(qtyLabel('m2', 6, 'ru')).toBe(`6${NBSP}м²`);
    expect(qtyLabel('seat', 3, 'ru')).toBe(`3${NBSP}места`);
    expect(qtyLabel('seat', 5, 'ru')).toBe(`5${NBSP}мест`);
    expect(qtyLabel('piece', 2, 'ru')).toBe(`2${NBSP}шт.`);
    expect(qtyLabel('seat', 3, 'kk')).toBe(`3${NBSP}орын`);
    expect(qtyLabel('piece', 2, 'kk')).toBe(`2${NBSP}дана`);
  });

  it('falls back to Russian when the Kazakh text is missing or blank', () => {
    expect(l10n({ ru: 'Ковёр', kk: 'Кілем' }, 'kk')).toBe('Кілем');
    expect(l10n({ ru: 'Ковёр' }, 'kk')).toBe('Ковёр');
    expect(l10n({ ru: 'Ковёр', kk: '  ' }, 'kk')).toBe('Ковёр');
    expect(l10n({ ru: 'Ковёр', kk: 'Кілем' }, 'ru')).toBe('Ковёр');
  });
});

describe('toISODate', () => {
  it('uses the local calendar date', () => {
    expect(toISODate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(toISODate(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31');
  });
});
