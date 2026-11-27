import { z } from 'zod';
import { normalizePhone } from './format';

export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 900 * 1024;
/** Kazakhstan has been on UTC+5 since March 2024. */
export const KZ_OFFSET_MS = 5 * 3600_000;
export const DATE_AHEAD_DAYS = 60;

export const ORDER_STATUSES = ['new', 'confirmed', 'done', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const ref = z.string().min(1).max(40);

const phone = z.string().max(40).transform((s, ctx) => {
  const digits = normalizePhone(s);
  if (!digits) {
    ctx.addIssue({ code: 'custom', message: 'phone' });
    return z.NEVER;
  }
  return digits;
});

/** What the customer app sends. Prices are not part of it: the server prices the order itself. */
export const orderInputSchema = z.object({
  clientKey: z.uuid(),
  lang: z.enum(['ru', 'kk']).default('ru'),
  cityId: ref.nullish(),
  items: z
    .array(
      z.object({
        serviceId: ref,
        tariffId: ref,
        length: z.number().optional(),
        width: z.number().optional(),
        qty: z.number().optional(),
        extras: z.array(ref).max(20).default([]),
      }),
    )
    .min(1)
    .max(30),
  options: z.array(ref).max(20).default([]),
  customer: z.object({
    name: z.string().trim().min(1).max(80),
    phone,
    address: z.string().trim().min(3).max(300),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    slot: z.string().trim().min(1).max(30),
    comment: z.string().trim().max(1000).default(''),
  }),
  /** data:image/(jpeg|png|webp);base64,… — resized in the browser before sending. */
  photos: z.array(z.string().max(1_300_000)).max(MAX_PHOTOS).default([]),
  consent: z.literal(true),
  /** Honeypot: hidden from people, bots fill it in. */
  website: z.string().max(0).default(''),
});

export type OrderInput = z.input<typeof orderInputSchema>;
export type ParsedOrder = z.output<typeof orderInputSchema>;

/** Today's date in Kazakhstan as YYYY-MM-DD, shifted by `days`. */
export function kzToday(now: Date, days = 0): string {
  return new Date(now.getTime() + KZ_OFFSET_MS + days * 86400_000).toISOString().slice(0, 10);
}

export function issuesToFields(issues: { path: PropertyKey[] }[]): string[] {
  return [...new Set(issues.map((i) => i.path.map(String).join('.')))];
}
