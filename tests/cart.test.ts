import { describe, expect, it } from 'vitest';
import { demoCatalog } from '../src/shared/demo';
import { newItem, sanitizeCart, switchService } from '../src/web/client/cart';

describe('newItem', () => {
  it('starts a carpet as the first type, first offered tariff, 3 × 2 m', () => {
    expect(newItem(demoCatalog, 'carpets', 'k1')).toEqual({ key: 'k1', serviceId: 'carpet_synthetic', tariffId: 'std', length: 3, width: 2, extras: [] });
  });

  it('starts a sofa at 3 seats and a mattress at 1 piece', () => {
    expect(newItem(demoCatalog, 'furniture', 'k')).toMatchObject({ serviceId: 'sofa_straight', qty: 3 });
    expect(newItem(demoCatalog, 'mattresses', 'k')).toMatchObject({ serviceId: 'mattress_single', qty: 1 });
  });

  it('skips inactive services and returns null for an empty category', () => {
    const c = structuredClone(demoCatalog);
    c.services.find((s) => s.id === 'carpet_synthetic')!.active = false;
    expect(newItem(c, 'carpets', 'k')?.serviceId).toBe('carpet_wool');
    expect(newItem(c, 'nothing', 'k')).toBeNull();
  });
});

describe('switchService', () => {
  it('keeps the size and moves to an offered tariff', () => {
    const item = { key: 'k', serviceId: 'carpet_synthetic', tariffId: 'std', length: 4, width: 2.5, extras: ['stains'] };
    expect(switchService(demoCatalog, item, 'carpet_silk')).toEqual({ ...item, serviceId: 'carpet_silk', tariffId: 'deep' });
  });

  it('keeps the tariff when the new service offers it', () => {
    const item = { key: 'k', serviceId: 'sofa_straight', tariffId: 'premium', qty: 4, extras: [] };
    expect(switchService(demoCatalog, item, 'sofa_corner')).toEqual({ ...item, serviceId: 'sofa_corner' });
  });

  it('resets the amount when the unit changes', () => {
    const item = { key: 'k', serviceId: 'sofa_straight', tariffId: 'std', qty: 4, extras: [] };
    expect(switchService(demoCatalog, item, 'armchair')).toEqual({ key: 'k', serviceId: 'armchair', tariffId: 'std', qty: 1, extras: [] });
  });
});

describe('sanitizeCart', () => {
  it('drops removed services, moves dropped tariffs and inactive extras, and says what changed', () => {
    const c = structuredClone(demoCatalog);
    c.services = c.services.filter((s) => s.id !== 'pillow');
    delete c.services.find((s) => s.id === 'armchair')!.prices.premium;
    c.extras.find((e) => e.id === 'stains')!.active = false;
    const items = [
      { key: 'a', serviceId: 'pillow', tariffId: 'std', qty: 2, extras: [] },
      { key: 'b', serviceId: 'armchair', tariffId: 'premium', qty: 1, extras: ['stains', 'antiallergen'] },
      { key: 'c', serviceId: 'carpet_wool', tariffId: 'deep', length: 3, width: 2, extras: [] },
    ];
    const r = sanitizeCart(c, items);
    expect(r.removed).toBe(1);
    expect(r.changed).toBe(true);
    expect(r.items).toEqual([
      { key: 'b', serviceId: 'armchair', tariffId: 'std', qty: 1, extras: ['antiallergen'] },
      { key: 'c', serviceId: 'carpet_wool', tariffId: 'deep', length: 3, width: 2, extras: [] },
    ]);
  });

  it('leaves a valid cart untouched', () => {
    const items = [{ key: 'c', serviceId: 'carpet_wool', tariffId: 'deep', length: 3, width: 2, extras: ['stains'] }];
    expect(sanitizeCart(demoCatalog, items)).toEqual({ items, removed: 0, changed: false });
  });
});
