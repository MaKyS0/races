import { z } from 'zod';

/** Icons the owner can pick for a category; drawn in src/web/icons.tsx. */
export const ICONS = ['carpet', 'sofa', 'corner_sofa', 'armchair', 'chair', 'mattress', 'pillow', 'curtain', 'car', 'stroller', 'other'] as const;
export type IconKey = (typeof ICONS)[number];

/** How a service is measured: square metres (length × width), pieces, or seats. */
export const UNITS = ['m2', 'piece', 'seat'] as const;
export type Unit = (typeof UNITS)[number];

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, 'id: латиница, цифры, - и _');
const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(10_000_000);

/** A text in Russian with an optional Kazakh version (falls back to Russian). */
export const l10nSchema = z.object({ ru: text(120), kk: optText(120).optional() });
const l10nLong = z.object({ ru: optText(600), kk: optText(600).optional() });

const category = z.object({ id, name: l10nSchema, icon: z.enum(ICONS) });
const tariff = z.object({ id, name: l10nSchema, description: l10nLong.optional() });
const service = z.object({
  id,
  categoryId: id,
  name: l10nSchema,
  description: l10nLong.optional(),
  unit: z.enum(UNITS),
  /** Price per unit for each tariff the service is offered in (tariffId → ₸). */
  prices: z.record(id, money),
  /** The line base never goes below this amount. */
  minCharge: money.default(0),
  active: z.boolean().default(true),
});
const extra = z.object({
  id,
  name: l10nSchema,
  /** perUnit: price × m² / pieces / seats of the line; perItem: once per line. */
  mode: z.enum(['perUnit', 'perItem']),
  price: money,
  /** Categories where the extra is offered; empty means everywhere. */
  categoryIds: z.array(id).max(20).default([]),
  active: z.boolean().default(true),
});
const option = z.object({
  id,
  name: l10nSchema,
  description: l10nLong.optional(),
  /** fixed: value in ₸; percent: value % of the items total. */
  mode: z.enum(['fixed', 'percent']),
  value: z.number().int().min(0).max(1_000_000),
  active: z.boolean().default(true),
});
const city = z.object({
  id,
  name: l10nSchema,
  markupPercent: z.number().int().min(-50).max(200),
  active: z.boolean().default(true),
});

export const catalogSchema = z
  .object({
    currency: z.string().trim().min(1).max(4).default('₸'),
    categories: z.array(category).min(1).max(20),
    tariffs: z.array(tariff).min(1).max(6),
    services: z.array(service).min(1).max(150),
    extras: z.array(extra).max(40).default([]),
    options: z.array(option).max(20).default([]),
    cities: z.array(city).max(50).default([]),
    timeSlots: z.array(text(30)).min(1).max(12),
    minOrder: money.default(0),
  })
  .superRefine((c, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const unique = (list: { id: string }[], key: string) => {
      const seen = new Set<string>();
      list.forEach((x, i) => {
        if (seen.has(x.id)) issue([key, i, 'id'], 'повторяется id');
        seen.add(x.id);
      });
    };
    unique(c.categories, 'categories');
    unique(c.tariffs, 'tariffs');
    unique(c.services, 'services');
    unique(c.extras, 'extras');
    unique(c.options, 'options');
    unique(c.cities, 'cities');

    const categories = new Set(c.categories.map((x) => x.id));
    const tariffs = new Set(c.tariffs.map((x) => x.id));
    c.services.forEach((s, i) => {
      if (!categories.has(s.categoryId)) issue(['services', i, 'categoryId'], 'нет такой категории');
      const keys = Object.keys(s.prices);
      if (keys.length === 0) issue(['services', i, 'prices'], 'нужна цена хотя бы в одном тарифе');
      for (const k of keys) if (!tariffs.has(k)) issue(['services', i, 'prices', k], 'нет такого тарифа');
    });
    c.extras.forEach((e, i) =>
      e.categoryIds.forEach((cid, j) => {
        if (!categories.has(cid)) issue(['extras', i, 'categoryIds', j], 'нет такой категории');
      }),
    );
    c.options.forEach((o, i) => {
      if (o.mode === 'percent' && o.value > 300) issue(['options', i, 'value'], 'не больше 300 %');
    });
  });

export type Catalog = z.output<typeof catalogSchema>;
export type L10n = z.output<typeof l10nSchema>;
export type Category = Catalog['categories'][number];
export type Tariff = Catalog['tariffs'][number];
export type Service = Catalog['services'][number];
export type Extra = Catalog['extras'][number];
export type OrderOption = Catalog['options'][number];
export type City = Catalog['cities'][number];

const phoneDigits = z.string().regex(/^7\d{10}$/, 'телефон: 11 цифр, начиная с 7');
const optionalPhone = z.union([phoneDigits, z.literal('')]);

/** The company profile shown to customers. The logo itself lives in app.assets. */
export const companySchema = z.object({
  name: text(60),
  tagline: l10nLong.default({ ru: '' }),
  phone: optionalPhone.default(''),
  whatsapp: optionalPhone.default(''),
  hours: l10nLong.default({ ru: '' }),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0B6E78'),
  /** Bumped on every logo upload; null when there is no logo. */
  logoVersion: z.number().int().min(1).nullable().default(null),
  instagram: z.string().trim().max(60).default(''),
});
export type Company = z.output<typeof companySchema>;
