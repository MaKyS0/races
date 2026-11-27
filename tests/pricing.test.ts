import { describe, expect, it } from 'vitest';
import { catalogSchema, type Catalog } from '../src/shared/catalog';
import { quote, QuoteError, startingPrice, type QuoteInput } from '../src/shared/pricing';

// A small hand-written catalog: every expected number below is computed by hand from these prices.
const catalog: Catalog = {
  currency: '₸',
  categories: [
    { id: 'carpets', name: { ru: 'Ковры', kk: 'Кілемдер' }, icon: 'carpet' },
    { id: 'furniture', name: { ru: 'Мебель' }, icon: 'sofa' },
  ],
  tariffs: [
    { id: 'std', name: { ru: 'Стандарт' } },
    { id: 'deep', name: { ru: 'Глубокая', kk: 'Терең' } },
  ],
  services: [
    { id: 'carpet_syn', categoryId: 'carpets', name: { ru: 'Ковёр синтетический' }, unit: 'm2', prices: { std: 1000, deep: 1500 }, minCharge: 3000, active: true },
    { id: 'sofa', categoryId: 'furniture', name: { ru: 'Диван' }, unit: 'seat', prices: { std: 4000, deep: 6000 }, minCharge: 0, active: true },
    { id: 'chair', categoryId: 'furniture', name: { ru: 'Стул' }, unit: 'piece', prices: { std: 2000 }, minCharge: 0, active: true },
    { id: 'hidden', categoryId: 'furniture', name: { ru: 'Скрытая' }, unit: 'piece', prices: { std: 100 }, minCharge: 0, active: false },
  ],
  extras: [
    { id: 'stains', name: { ru: 'Пятна' }, mode: 'perItem', price: 2000, categoryIds: [], active: true },
    { id: 'odor_carpet', name: { ru: 'Запах' }, mode: 'perUnit', price: 300, categoryIds: ['carpets'], active: true },
    { id: 'odor_off', name: { ru: 'Выключено' }, mode: 'perItem', price: 500, categoryIds: [], active: false },
  ],
  options: [
    { id: 'urgent', name: { ru: 'Срочно' }, mode: 'percent', value: 20, active: true },
    { id: 'pickup', name: { ru: 'Забор и доставка' }, mode: 'fixed', value: 3000, active: true },
  ],
  cities: [
    { id: 'alm', name: { ru: 'Алматы' }, markupPercent: 0, active: true },
    { id: 'ast', name: { ru: 'Астана' }, markupPercent: 15, active: true },
    { id: 'shy', name: { ru: 'Шымкент' }, markupPercent: -10, active: true },
    { id: 'off', name: { ru: 'Закрытый' }, markupPercent: 0, active: false },
  ],
  timeSlots: ['09:00–12:00', '12:00–15:00'],
  minOrder: 5000,
};

const q = (input: QuoteInput) => quote(catalog, input);
const carpet = (length: number, width: number, tariffId = 'std', extras: string[] = []) =>
  ({ serviceId: 'carpet_syn', tariffId, length, width, extras });

function errorOf(fn: () => unknown): QuoteError {
  try {
    fn();
  } catch (e) {
    if (e instanceof QuoteError) return e;
    throw e;
  }
  throw new Error('expected a QuoteError');
}

describe('quote: lines', () => {
  it('prices a carpet by area times the tariff price', () => {
    const r = q({ items: [carpet(3, 2, 'deep')] });
    expect(r.lines[0]).toMatchObject({ qty: 6, unitPrice: 1500, base: 9000, total: 9000, unit: 'm2', minChargeApplied: false });
    expect(r.total).toBe(9000);
  });

  it('rounds area to hundredths, half up, without float drift', () => {
    // 2.55 × 1.5 = 3.825 m² → 3.83 m²; 3.83 × 1000 = 3830
    const r = q({ items: [carpet(2.55, 1.5)] });
    expect(r.lines[0].qty).toBe(3.83);
    expect(r.lines[0].base).toBe(3830);
  });

  it('applies the per-item minimum charge', () => {
    const r = q({ items: [carpet(1, 1)] });
    expect(r.lines[0]).toMatchObject({ base: 3000, minChargeApplied: true, total: 3000 });
  });

  it('charges seats and pieces by count', () => {
    const r = q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 3 }, { serviceId: 'chair', tariffId: 'std', qty: 2 }] });
    expect(r.lines.map((l) => l.base)).toEqual([12000, 4000]);
    expect(r.itemsTotal).toBe(16000);
  });

  it('adds per-unit and per-item extras to the line', () => {
    const r = q({ items: [carpet(3, 2, 'deep', ['stains', 'odor_carpet'])] });
    expect(r.lines[0].extras.map((e) => [e.id, e.amount])).toEqual([['stains', 2000], ['odor_carpet', 1800]]);
    expect(r.lines[0].total).toBe(12800);
  });

  it('counts a repeated extra once', () => {
    const r = q({ items: [carpet(3, 2, 'deep', ['stains', 'stains'])] });
    expect(r.lines[0].total).toBe(11000);
  });

  it('keeps localized names for the order snapshot', () => {
    const r = q({ items: [carpet(3, 2, 'deep')] });
    expect(r.lines[0].name).toEqual({ ru: 'Ковёр синтетический' });
    expect(r.lines[0].categoryName).toEqual({ ru: 'Ковры', kk: 'Кілемдер' });
    expect(r.lines[0].tariffName).toEqual({ ru: 'Глубокая', kk: 'Терең' });
  });
});

describe('quote: order totals', () => {
  it('adds percent options on the items total and fixed options as they are', () => {
    const r = q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 3 }], options: ['urgent', 'pickup'] });
    expect(r.options.map((o) => o.amount)).toEqual([2400, 3000]);
    expect(r.optionsTotal).toBe(5400);
    expect(r.subtotal).toBe(17400);
    expect(r.total).toBe(17400);
  });

  it('applies a city markup on the subtotal', () => {
    const r = q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 3 }], cityId: 'ast' });
    expect(r.city).toMatchObject({ id: 'ast', percent: 15, amount: 1800 });
    expect(r.total).toBe(13800);
  });

  it('applies a city discount, rounding half away from zero', () => {
    // 1.23 m² × 1500 = 1845, raised to the 3000 minimum; 3 seats × 4000 = 12000; subtotal 15000; −10 % = −1500
    const r = q({
      items: [carpet(1.23, 1, 'deep'), { serviceId: 'sofa', tariffId: 'std', qty: 3 }],
      cityId: 'shy',
    });
    expect(r.lines[0].base).toBe(3000); // 1845 is below the 3000 minimum charge
    expect(r.subtotal).toBe(15000);
    expect(r.city?.amount).toBe(-1500);
    const r2 = q({
      items: [carpet(2.46, 1, 'deep'), { serviceId: 'sofa', tariffId: 'std', qty: 3 }],
      cityId: 'shy',
    });
    // 2.46 × 1500 = 3690; subtotal 15690; −10 % = −1569
    expect(r2.city?.amount).toBe(-1569);
    const r3 = q({
      items: [carpet(2.45, 3, 'deep'), { serviceId: 'chair', tariffId: 'std', qty: 1 }],
      cityId: 'shy',
    });
    // 7.35 m² × 1500 = 11025; + 2000 = 13025; −10 % = −1302.5 → −1303
    expect(r3.subtotal).toBe(13025);
    expect(r3.city?.amount).toBe(-1303);
    expect(r3.total).toBe(11722);
  });

  it('applies the city markup to the subtotal that includes options', () => {
    // 12000 + pickup 3000 = 15000; +15 % = 2250
    const r = q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 3 }], options: ['pickup'], cityId: 'ast' });
    expect(r.city?.amount).toBe(2250);
    expect(r.total).toBe(17250);
  });

  it('checks the minimum order after the city discount', () => {
    // 3.4 m² × 1000 = 3400 + chair 2000 = 5400; −10 % = −540 → 4860, below the 5000 minimum
    const r = q({ items: [carpet(3.4, 1), { serviceId: 'chair', tariffId: 'std', qty: 1 }], cityId: 'shy' });
    expect(r.subtotal).toBe(5400);
    expect(r.minOrderApplied).toBe(true);
    expect(r.total).toBe(5000);
  });

  it('has no city part when no city is chosen', () => {
    const r = q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 3 }] });
    expect(r.city).toBeNull();
  });

  it('raises the total to the minimum order', () => {
    const r = q({ items: [{ serviceId: 'chair', tariffId: 'std', qty: 1 }] });
    expect(r.subtotal).toBe(2000);
    expect(r.total).toBe(5000);
    expect(r.minOrderApplied).toBe(true);
  });
});

describe('quote: rejects bad input', () => {
  it('rejects unknown and inactive services', () => {
    expect(errorOf(() => q({ items: [{ serviceId: 'hidden', tariffId: 'std', qty: 1 }] }))).toMatchObject({ code: 'unknown_service', index: 0 });
    expect(errorOf(() => q({ items: [carpet(2, 2), { serviceId: 'nope', tariffId: 'std', qty: 1 }] }))).toMatchObject({ code: 'unknown_service', index: 1 });
  });

  it('rejects a tariff the service does not offer', () => {
    expect(errorOf(() => q({ items: [{ serviceId: 'chair', tariffId: 'deep', qty: 1 }] })).code).toBe('unknown_tariff');
  });

  it('rejects sizes outside 0.1–30 m and missing sizes', () => {
    for (const [l, w] of [[0.05, 2], [31, 2], [Number.NaN, 2], [2, Number.POSITIVE_INFINITY]]) {
      expect(errorOf(() => q({ items: [carpet(l, w)] })).code).toBe('bad_size');
    }
    expect(errorOf(() => q({ items: [{ serviceId: 'carpet_syn', tariffId: 'std', length: 2 }] })).code).toBe('bad_size');
  });

  it('rejects counts outside 1–50 and fractional counts', () => {
    for (const qty of [0, 51, 2.5, undefined]) {
      expect(errorOf(() => q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty }] })).code).toBe('bad_qty');
    }
  });

  it('rejects extras outside their categories and inactive extras', () => {
    expect(errorOf(() => q({ items: [{ serviceId: 'sofa', tariffId: 'std', qty: 2, extras: ['odor_carpet'] }] }))).toMatchObject({ code: 'unknown_extra', index: 0 });
    expect(errorOf(() => q({ items: [carpet(2, 2, 'std', ['odor_off'])] })).code).toBe('unknown_extra');
  });

  it('rejects unknown options and inactive cities', () => {
    expect(errorOf(() => q({ items: [carpet(2, 2)], options: ['nope'] })).code).toBe('unknown_option');
    expect(errorOf(() => q({ items: [carpet(2, 2)], cityId: 'off' })).code).toBe('unknown_city');
  });

  it('rejects an empty order', () => {
    expect(errorOf(() => q({ items: [] })).code).toBe('empty');
  });

  it('rejects more than 30 items', () => {
    const items = Array.from({ length: 31 }, () => ({ serviceId: 'chair', tariffId: 'std', qty: 1 }));
    expect(errorOf(() => q({ items })).code).toBe('too_many');
    expect(q({ items: items.slice(0, 30) }).itemsTotal).toBe(60000);
  });
});

describe('startingPrice', () => {
  it('returns the lowest active price in a category with its unit', () => {
    expect(startingPrice(catalog, 'carpets')).toEqual({ price: 1000, unit: 'm2' });
    expect(startingPrice(catalog, 'furniture')).toEqual({ price: 2000, unit: 'piece' });
    expect(startingPrice(catalog, 'missing')).toBeNull();
  });
});

describe('catalogSchema', () => {
  it('accepts the test catalog', () => {
    expect(catalogSchema.safeParse(catalog).success).toBe(true);
  });

  it('rejects a service in a missing category', () => {
    const bad = structuredClone(catalog);
    bad.services[0].categoryId = 'ghost';
    expect(catalogSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a price for a missing tariff', () => {
    const bad = structuredClone(catalog);
    bad.services[0].prices = { std: 1000, ghost: 10 };
    expect(catalogSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects duplicate ids', () => {
    const bad = structuredClone(catalog);
    bad.tariffs.push({ id: 'std', name: { ru: 'Дубль' } });
    expect(catalogSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a service without any price', () => {
    const bad = structuredClone(catalog);
    bad.services[1].prices = {};
    expect(catalogSchema.safeParse(bad).success).toBe(false);
  });
});
