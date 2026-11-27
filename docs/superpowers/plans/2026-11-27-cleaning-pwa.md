# PWA химчистки: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** клиентский калькулятор с оформлением заказа и кабинет владельца с редактором цен, один код для Supabase (тест) и своего сервера в РК.

**Architecture:** Preact-PWA (две точки входа) + Hono API только на Web API + Postgres (схема `app`). API запускается через `src/server/node.ts` (Node) и `src/server/deno.ts` (Supabase Edge Function, бандл esbuild).

**Tech Stack:** Preact 10, @preact/signals, Vite 8, vite-plugin-pwa (injectManifest), Hono 4, postgres.js 3.4, Zod 4, Vitest 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-27-cleaning-pwa-design.md`

## Global Constraints

- Node ≥ 22, Postgres ≥ 16 (Supabase 17, локально 16).
- В `src/server/*` (кроме `node.ts`, `cli.ts`) и `src/shared/*` нет импортов `node:*`: только fetch, WebCrypto, TextEncoder.
- Все суммы — целые тенге; формат `12 400 ₸`.
- Телефон хранится как 11 цифр, начинается с 7; показ `+7 701 123 45 67`.
- Языки `ru` и `kk`; `L10n = { ru: string; kk?: string }`, казахский падает на русский.
- Таблицы только в схеме `app`; на Supabase нет прав у `anon`/`authenticated`.
- Тексты: обычный регистр, без капса в подписях, без «→» в кнопках, без «·» как разделителя.

## Review Focus

1. Ввод «2,5» с запятой в размерах: должен считаться как 2.5 (тест в задаче 2: `parseDecimal`).
2. Телефон «8 701 123 45 67», «+7 (701) 123-45-67», «7011234567»: нормализуется в `77011234567`, иное отклоняется (задача 2: `normalizePhone`).
3. Каталог изменился, пока у клиента открыта корзина (услуга или тариф удалены): сервер отвечает 409 с кодом `catalog_changed`, клиент перезагружает каталог и убирает недоступные позиции (задача 3: тест `rejects items for removed services`).
4. Двойное нажатие или повтор после обрыва связи: тот же `clientKey` возвращает тот же заказ (задача 3: тест `same clientKey returns same order`).
5. Огромные фото: браузер сжимает; сервер отклоняет больше 3 фото или больше 900 КБ на фото с понятной ошибкой (задача 3: тест `rejects oversized photos`).

---

### Task 1: Каркас, каталог и движок цен

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `src/shared/catalog.ts`, `src/shared/pricing.ts`, `src/shared/demo.ts`; Test `tests/pricing.test.ts`.

**Interfaces — Produces:**
- `catalogSchema`, `companySchema` (Zod), типы `Catalog`, `Company`, `L10n`, `Unit = 'm2'|'piece'|'seat'`.
- `quote(catalog: Catalog, input: QuoteInput): Quote` бросает `QuoteError { code: 'unknown_service'|'unknown_tariff'|'unknown_extra'|'unknown_option'|'unknown_city'|'bad_size'|'bad_qty'|'empty', index?: number }`.
- `QuoteInput = { items: { serviceId; tariffId; length?; width?; qty?; extras: string[] }[]; options: string[]; cityId?: string }`.
- `Quote = { lines: QuoteLine[]; options: {id; name; amount}[]; itemsTotal; optionsTotal; subtotal; city: {id; name; percent; amount} | null; minOrderApplied: boolean; total; currency }`.
- `QuoteLine = { serviceId; name; tariffId; tariffName; unit; qty; unitPrice; base; minChargeApplied; extras: {id; name; amount}[]; total }`.
- `demoCatalog: Catalog`, `demoCompany: Company`; `startingPrice(catalog, categoryId): { price; unit } | null`.

- [ ] Тесты: ковёр 3×2 м по 1200 ₸ = 7200; 2,55×1,5 → 3,83 м² (округление до 0,01); место × 3; минимум позиции; доп. услуга perUnit и perItem; опция percent от суммы позиций; наценка города −10 %/+15 %; минимальный заказ; ошибки для неизвестных id и размеров вне 0,1–30; недоступный тариф у услуги.
- [ ] Реализация, тесты зелёные, коммит.

### Task 2: Форматирование и тексты

**Files:** Create `src/shared/format.ts`, `src/web/i18n.ts`, `src/web/i18n/ru.ts`, `src/web/i18n/kk.ts`; Test `tests/format.test.ts`.

**Produces:** `formatMoney(n, currency='₸')`, `parseDecimal(s): number | null`, `normalizePhone(s): string | null`, `formatPhone(digits)`, `formatArea(m2)`, `pluralRu(n, [one, few, many])`, `l10n(v: L10n, lang)`, `t(key, params?)`, `lang` (signal), `setLang`.

- [ ] Тесты по Review Focus 1–2, деньги `12 400 ₸`, плюрализация 1/2/5/11/21.
- [ ] Реализация, коммит.

### Task 3: Сервер: база, публичное API

**Files:** Create `src/server/db.ts`, `src/server/migrations.ts`, `src/server/repo.ts`, `src/server/app.ts`, `src/server/ratelimit.ts`, `src/shared/order.ts`; Test `tests/api.test.ts` (локальный Postgres, база `cleaning_test`).

**Produces:**
- `createSql(url: string): Sql` (postgres.js, `prepare:false`), `migrate(sql)`.
- `createApp(deps: { sql: Sql; defer?: (p: Promise<unknown>) => void; fetch?: typeof fetch; now?: () => Date }): Hono` с `basePath('/api')`.
- `orderInputSchema` (клиент и сервер): `{ clientKey: uuid; lang; cityId?; items; options; customer: { name; phone; address; date: 'YYYY-MM-DD'; slot; comment? }; photos: string[] (data URL); consent: true; website: '' (honeypot) }`.

- [ ] Тесты: `GET /api/catalog` сеет демо при пустой базе; `POST /api/orders` считает итог на сервере (подменённый total игнорируется); 400 на плохой телефон; 409 `catalog_changed`; идемпотентность; лимит фото; 429 после 10 заказов с одного IP за 10 минут.
- [ ] Реализация, коммит.

### Task 4: API кабинета

**Files:** Create `src/server/auth.ts`, modify `src/server/app.ts`, `src/server/repo.ts`; Test `tests/auth.test.ts`, `tests/admin-api.test.ts`.

**Produces:** `hashPassword(pw): Promise<string>` (`pbkdf2$210000$salt$hash`), `verifyPassword(pw, stored): Promise<boolean>`, `createAdmin(sql, email, password)`, cookie `sid`.

- [ ] Тесты: неверный пароль 401, верный ставит cookie; без cookie 401; список заказов с фильтром статуса и счётчиками; PATCH статуса и заметки; PUT каталога валидирует и сохраняет; PUT компании; смена пароля; статистика.
- [ ] Реализация, коммит.

### Task 5: Уведомления

**Files:** Create `src/server/webpush.ts`, `src/server/telegram.ts`, `src/server/notify.ts`; Test `tests/webpush.test.ts`, `tests/notify.test.ts`.

**Produces:** `encryptPayload(sub, payload, { salt?, asKeyPair? })` (RFC 8291), `vapidAuthHeader(endpoint, keys, sub)`, `sendPush(sql, payload)`, `telegram.call(token, method, body)`, `notifyNewOrder(sql, order, fetch)`.

- [ ] Тест-вектор RFC 8291 приложение A побайтно; JWT VAPID проверяется публичным ключом; 410 удаляет подписку; Telegram получает текст заказа (мок fetch).
- [ ] Реализация, коммит.

### Task 6: Точки входа и сборка API

**Files:** Create `src/server/node.ts`, `src/server/cli.ts`, `src/server/deno.ts`, `scripts/build-edge.mjs`, `scripts/build-server.mjs`.

- [ ] `npm run build` собирает фронт в `dist/`, сервер в `dist-server/`, функцию в `supabase/functions/api/index.js`.
- [ ] Проверка: Node-сервер отдаёт `/` и `/api/health`; бандл функции запускается в Deno локально и отвечает на `/api/catalog`. Коммит.

### Task 7: Основа интерфейса

**Files:** `src/web/styles/*.css`, `src/web/components/*`, `src/web/icons.tsx`, `src/web/api.ts`, `index.html`, `admin/index.html`.

**Produces:** `CarpetPlan({ length, width })`, `SofaPlan({ seats })`, `Stepper`, `Segmented`, `Sheet`, `Field`, `PhoneField`, `Money`, `Icon`, `api.get/post/put/patch`.

- [ ] Скриншот-стенд компонентов, проверка на 390 px. Коммит.

### Task 8: Клиентское приложение и PWA

**Files:** `src/web/client/*`, `src/web/sw.ts`, `public/icons/*`.

- [ ] Выбор вещи, редактор в нижней панели, корзина, оформление, экран «Заказ принят», черновик в localStorage, офлайн-сообщение. Коммит.

### Task 9: Кабинет

**Files:** `src/web/admin/*`.

- [ ] Вход, заказы (вкладки, автообновление, звук), карточка заказа, редактор цен, настройки (компания, логотип → иконки, цвет, push, Telegram, ссылка и QR, пароль). Коммит.

### Task 10: E2E и дизайн-проверка

**Files:** `e2e/flow.mjs`, `e2e/shots.mjs`.

- [ ] Полный сценарий: клиент заказывает ковёр и диван → владелец видит заказ, подтверждает → меняет цену → клиент видит новую цену. Скриншоты, критика, правки. Коммит.

### Task 11: Тестовое развёртывание

- [ ] Supabase: проект, функция `api`, проверка `/health`, владелец. Vercel: статика + `vercel.json`. Живой E2E. Коммит.

### Task 12: Комплект для сервера в РК и README

**Files:** `deploy/Dockerfile`, `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/install.sh`, `deploy/backup.sh`, `deploy/.env.example`, `README.md`.

- [ ] Сборка образа и запуск compose локально (если доступен Docker), README на русском. Коммит и пуш.
