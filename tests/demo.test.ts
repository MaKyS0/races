import { describe, expect, it } from 'vitest';
import { catalogSchema, companySchema } from '../src/shared/catalog';
import { demoCatalog, demoCompany } from '../src/shared/demo';
import { quote } from '../src/shared/pricing';

describe('demo data', () => {
  it('passes the catalog schema, so a fresh install starts with a valid price list', () => {
    const r = catalogSchema.safeParse(demoCatalog);
    expect(r.error?.issues ?? []).toEqual([]);
  });

  it('passes the company schema', () => {
    expect(companySchema.safeParse(demoCompany).success).toBe(true);
  });

  it('prices a typical order: wool carpet 3 × 2 deep with stains, 3-seat sofa standard', () => {
    // 6 m² × 1300 = 7800 + stains 1500 = 9300; 3 seats × 2500 = 7500; total 16800
    const r = quote(demoCatalog, {
      items: [
        { serviceId: 'carpet_wool', tariffId: 'deep', length: 3, width: 2, extras: ['stains'] },
        { serviceId: 'sofa_straight', tariffId: 'std', qty: 3 },
      ],
      cityId: 'almaty',
    });
    expect(r.total).toBe(16800);
  });
});
