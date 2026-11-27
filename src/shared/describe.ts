import { formatMeters, type Lang, l10n, qtyLabel } from './format';
import type { QuoteLine } from './pricing';

const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase('ru') + s.slice(1);

/** "Ковры, шерсть" */
export function lineTitle(line: Pick<QuoteLine, 'categoryName' | 'name'>, lang: Lang): string {
  const category = l10n(line.categoryName, lang);
  const name = l10n(line.name, lang);
  return category ? `${category}, ${lowerFirst(name)}` : name;
}

/** "3 × 2 м, 6 м²" or "3 места" */
export function lineSize(line: Pick<QuoteLine, 'unit' | 'qty' | 'length' | 'width'>, lang: Lang): string {
  if (line.unit === 'm2' && line.length && line.width) {
    return `${formatMeters(line.length).replace(/ м$/, '')} × ${formatMeters(line.width)}, ${qtyLabel('m2', line.qty, lang)}`;
  }
  return qtyLabel(line.unit, line.qty, lang);
}

/** "Алматы, ул. Абая 10" without repeating the city when the address already names it. */
export function fullAddress(city: string | null | undefined, address: string): string {
  if (!city || address.toLocaleLowerCase('ru').includes(city.toLocaleLowerCase('ru'))) return address;
  return `${city}, ${address}`;
}

/** "пт, 28 ноября" for a YYYY-MM-DD date. */
export function formatVisitDate(date: string, lang: Lang): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : 'ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d);
}
