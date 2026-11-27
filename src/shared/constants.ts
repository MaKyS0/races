/** Plain constants shared by the browser apps and the server (no zod here, it would land in the bundles). */

/** Icons the owner can pick for a category; drawn in src/web/icons.tsx. */
export const ICONS = ['carpet', 'sofa', 'corner_sofa', 'armchair', 'chair', 'mattress', 'pillow', 'curtain', 'car', 'stroller', 'other'] as const;
export type IconKey = (typeof ICONS)[number];

/** How a service is measured: square metres (length × width), pieces, or seats. */
export const UNITS = ['m2', 'piece', 'seat'] as const;
export type Unit = (typeof UNITS)[number];

export const ORDER_STATUSES = ['new', 'confirmed', 'done', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
