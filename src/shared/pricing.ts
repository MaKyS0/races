import type { Catalog, L10n, Unit } from './catalog';

export const SIZE_MIN = 0.1;
export const SIZE_MAX = 30;
export const QTY_MAX = 50;
export const ITEMS_MAX = 30;

export type QuoteErrorCode =
  | 'empty'
  | 'too_many'
  | 'unknown_service'
  | 'unknown_tariff'
  | 'bad_size'
  | 'bad_qty'
  | 'unknown_extra'
  | 'unknown_option'
  | 'unknown_city';

export class QuoteError extends Error {
  constructor(
    public readonly code: QuoteErrorCode,
    public readonly index?: number,
  ) {
    super(index === undefined ? code : `${code} (item ${index})`);
    this.name = 'QuoteError';
  }
}

export interface ItemInput {
  serviceId: string;
  tariffId: string;
  /** metres, for m² services */
  length?: number;
  width?: number;
  /** pieces or seats */
  qty?: number;
  extras?: string[];
}

export interface QuoteInput {
  items: ItemInput[];
  options?: string[];
  cityId?: string | null;
}

export interface Amount {
  id: string;
  name: L10n;
  amount: number;
}

export interface QuoteLine {
  serviceId: string;
  categoryId: string;
  categoryName: L10n;
  name: L10n;
  tariffId: string;
  tariffName: L10n;
  unit: Unit;
  length?: number;
  width?: number;
  /** m² (to 0.01) or a whole count */
  qty: number;
  unitPrice: number;
  base: number;
  minChargeApplied: boolean;
  extras: Amount[];
  total: number;
}

export interface Quote {
  lines: QuoteLine[];
  options: Amount[];
  itemsTotal: number;
  optionsTotal: number;
  subtotal: number;
  city: (Amount & { percent: number }) | null;
  minOrder: number;
  minOrderApplied: boolean;
  total: number;
  currency: string;
}

/** numerator / denominator rounded half away from zero; integers in, integer out. */
function divRound(numerator: number, denominator: number): number {
  const r = Math.round(Math.abs(numerator) / denominator);
  return numerator < 0 && r !== 0 ? -r : r;
}

const sizeOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= SIZE_MIN && v <= SIZE_MAX;

/**
 * Prices an order. Quantities are kept in hundredths (m² to 0.01, counts × 100) so that
 * every amount is integer arithmetic followed by one rounding.
 */
export function quote(catalog: Catalog, input: QuoteInput): Quote {
  if (input.items.length === 0) throw new QuoteError('empty');
  if (input.items.length > ITEMS_MAX) throw new QuoteError('too_many');

  const lines = input.items.map((item, index): QuoteLine => {
    const service = catalog.services.find((s) => s.id === item.serviceId && s.active);
    if (!service) throw new QuoteError('unknown_service', index);
    const tariff = catalog.tariffs.find((t) => t.id === item.tariffId);
    const unitPrice = service.prices[item.tariffId];
    if (!tariff || unitPrice === undefined) throw new QuoteError('unknown_tariff', index);

    let qtyHundredths: number;
    let size: { length?: number; width?: number } = {};
    if (service.unit === 'm2') {
      if (!sizeOk(item.length) || !sizeOk(item.width)) throw new QuoteError('bad_size', index);
      const lengthCm = Math.round(item.length * 100);
      const widthCm = Math.round(item.width * 100);
      qtyHundredths = divRound(lengthCm * widthCm, 100);
      size = { length: lengthCm / 100, width: widthCm / 100 };
    } else {
      const qty = item.qty;
      if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > QTY_MAX) throw new QuoteError('bad_qty', index);
      qtyHundredths = qty * 100;
    }

    let base = divRound(qtyHundredths * unitPrice, 100);
    const minChargeApplied = base < service.minCharge;
    if (minChargeApplied) base = service.minCharge;

    const extras = [...new Set(item.extras ?? [])].map((extraId): Amount => {
      const extra = catalog.extras.find((e) => e.id === extraId && e.active);
      if (!extra || (extra.categoryIds.length > 0 && !extra.categoryIds.includes(service.categoryId))) {
        throw new QuoteError('unknown_extra', index);
      }
      const amount = extra.mode === 'perUnit' ? divRound(qtyHundredths * extra.price, 100) : extra.price;
      return { id: extra.id, name: extra.name, amount };
    });

    return {
      serviceId: service.id,
      categoryId: service.categoryId,
      categoryName: catalog.categories.find((c) => c.id === service.categoryId)?.name ?? { ru: '' },
      name: service.name,
      tariffId: tariff.id,
      tariffName: tariff.name,
      unit: service.unit,
      ...size,
      qty: qtyHundredths / 100,
      unitPrice,
      base,
      minChargeApplied,
      extras,
      total: base + extras.reduce((sum, e) => sum + e.amount, 0),
    };
  });

  const itemsTotal = lines.reduce((sum, l) => sum + l.total, 0);

  const options = [...new Set(input.options ?? [])].map((optionId): Amount => {
    const option = catalog.options.find((o) => o.id === optionId && o.active);
    if (!option) throw new QuoteError('unknown_option');
    const amount = option.mode === 'percent' ? divRound(itemsTotal * option.value, 100) : option.value;
    return { id: option.id, name: option.name, amount };
  });
  const optionsTotal = options.reduce((sum, o) => sum + o.amount, 0);
  const subtotal = itemsTotal + optionsTotal;

  let city: Quote['city'] = null;
  if (input.cityId) {
    const found = catalog.cities.find((c) => c.id === input.cityId && c.active);
    if (!found) throw new QuoteError('unknown_city');
    city = { id: found.id, name: found.name, percent: found.markupPercent, amount: divRound(subtotal * found.markupPercent, 100) };
  }

  const beforeMinimum = subtotal + (city?.amount ?? 0);
  const minOrderApplied = beforeMinimum < catalog.minOrder;
  return {
    lines,
    options,
    itemsTotal,
    optionsTotal,
    subtotal,
    city,
    minOrder: catalog.minOrder,
    minOrderApplied,
    total: minOrderApplied ? catalog.minOrder : beforeMinimum,
    currency: catalog.currency,
  };
}

/** The lowest active price in a category ("от 900 ₸/м²"), or null for an empty category. */
export function startingPrice(catalog: Catalog, categoryId: string): { price: number; unit: Unit } | null {
  let best: { price: number; unit: Unit } | null = null;
  for (const s of catalog.services) {
    if (!s.active || s.categoryId !== categoryId) continue;
    for (const price of Object.values(s.prices)) {
      if (best === null || price < best.price) best = { price, unit: s.unit };
    }
  }
  return best;
}
